import { useMemo, useState } from 'react';
import { X, Loader2, Users, AlertTriangle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import {
    ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import { getAge } from '../../utils/ageUtils';
import type { Child, Enrollment, BillingMode } from '../../types';

interface Props {
    child: Child;
    onClose: () => void;
}

/**
 * Inscribe a un niño en uno o varios grupos de actividad del curso activo.
 *
 * El precio se congela en la inscripción (`unit_price`): si más adelante sube
 * la cuota del grupo, quien ya estaba inscrito mantiene la suya.
 */
export function EnrollChildModal({ child, onClose }: Props) {
    const { user } = useAuth();
    const activities = useDataStore((s) => s.activities);
    const centers = useDataStore((s) => s.centers);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const enrollments = useDataStore((s) => s.enrollments);
    const addEnrollments = useDataStore((s) => s.addEnrollments);
    const updateActivityGroup = useDataStore((s) => s.updateActivityGroup);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const course = getCurrentCourse();
    const age = getAge(child.birth_date);

    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [startDate, setStartDate] = useState(() => {
        const now = new Date();
        // Alta el día 1 del mes en curso: el prorrateo de la primera cuota
        // ya se calcula sobre las sesiones reales.
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    });
    const [onlyMyCenter, setOnlyMyCenter] = useState(Boolean(child.center_id));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    /** Grupos abiertos del curso donde el niño aún no está inscrito. */
    const available = useMemo(() => {
        if (!course) return [];
        const already = new Set(
            enrollments
                .filter((e) => e.child_id === child.id && e.status !== 'cancelled')
                .map((e) => e.activity_group_id)
        );
        return activityGroups
            .filter((g) => g.course_id === course.id)
            .filter((g) => !already.has(g.id))
            .filter((g) => g.status === 'open' || g.status === 'running')
            .filter((g) => !onlyMyCenter || g.center_id === child.center_id)
            .map((g) => {
                const activity = activities.find((a) => a.id === g.activity_id);
                const center = centers.find((c) => c.id === g.center_id);
                const capacity = g.max_capacity ?? 0;
                const full = capacity > 0 && (g.current_enrollment ?? 0) >= capacity;
                const minAge = g.age_min ?? activity?.age_min;
                const maxAge = g.age_max ?? activity?.age_max;
                const ageMismatch =
                    (minAge != null && age < minAge) || (maxAge != null && age > maxAge);
                return { group: g, activity, center, full, ageMismatch };
            })
            .filter((row) => row.activity)
            .sort(
                (a, b) =>
                    (a.center?.name ?? '').localeCompare(b.center?.name ?? '', 'es') ||
                    (a.activity?.name ?? '').localeCompare(b.activity?.name ?? '', 'es')
            );
    }, [
        course,
        activityGroups,
        enrollments,
        activities,
        centers,
        child.id,
        child.center_id,
        onlyMyCenter,
        age,
    ]);

    function toggle(id: string) {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    async function handleSubmit() {
        if (!course || !user?.organization_id) return;
        if (selected.size === 0) {
            setError('Selecciona al menos una actividad.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const rows = [...selected].map((groupId) => {
                const row = available.find((r) => r.group.id === groupId)!;
                const g = row.group;
                const a = row.activity!;
                const mode: BillingMode = g.billing_mode ?? a.billing_mode;
                // Precio efectivo: el del grupo si lo tiene, si no el del catálogo.
                const price =
                    mode === 'monthly'
                        ? (g.price_month ?? a.default_price_month)
                        : mode === 'quarterly'
                          ? (g.price_quarter ?? a.default_price_quarter)
                          : mode === 'per_session'
                            ? (g.price_session ?? a.default_price_session)
                            : (g.price_one_off ?? a.default_price_one_off);

                return {
                    organization_id: user.organization_id!,
                    child_id: child.id,
                    activity_group_id: g.id,
                    center_id: g.center_id,
                    course_id: course.id,
                    // Si el grupo está lleno entra en lista de espera.
                    status: row.full ? ('waitlist' as const) : ('confirmed' as const),
                    start_date: startDate,
                    billing_mode: mode,
                    unit_price: price ?? 0,
                    enrollment_fee: g.enrollment_fee ?? a.enrollment_fee ?? 0,
                    enrollment_source: 'admin',
                    confirmed_at: row.full ? null : new Date().toISOString(),
                };
            });

            const { data, error: dbError } = await supabase
                .from('enrollments')
                .insert(rows)
                .select();
            if (dbError) throw dbError;

            const created = (data ?? []) as Enrollment[];
            addEnrollments(created);

            // El trigger de la BD ya recalculó los contadores; los reflejamos
            // en el store para no tener que recargar.
            for (const e of created) {
                const g = activityGroups.find((x) => x.id === e.activity_group_id);
                if (!g) continue;
                updateActivityGroup(g.id, {
                    current_enrollment:
                        e.status === 'waitlist'
                            ? g.current_enrollment
                            : (g.current_enrollment ?? 0) + 1,
                    waitlist_count:
                        e.status === 'waitlist'
                            ? (g.waitlist_count ?? 0) + 1
                            : g.waitlist_count,
                });
            }

            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al inscribir');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto animate-slideIn">
                <div className="flex items-start justify-between p-4 sm:p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
                    <div>
                        <h2 className="text-lg font-semibold text-gray-900">Inscribir en actividades</h2>
                        <p className="text-sm text-gray-500 mt-1">
                            {child.first_name} {child.last_name} · {age} años
                            {course && ` · ${course.name}`}
                        </p>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-4 sm:p-6 space-y-5">
                    {!course ? (
                        <p className="text-center text-gray-500 py-8">No hay curso activo.</p>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-end gap-4">
                                <div className="w-full sm:flex-1 sm:min-w-48">
                                    <label className="label">Fecha de alta</label>
                                    <input
                                        type="date"
                                        className="input"
                                        value={startDate}
                                        onChange={(e) => setStartDate(e.target.value)}
                                    />
                                    <p className="text-xs text-gray-500 mt-1">
                                        La primera cuota se prorratea según las sesiones que queden.
                                    </p>
                                </div>
                                {child.center_id && (
                                    <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer pb-6">
                                        <input
                                            type="checkbox"
                                            checked={onlyMyCenter}
                                            onChange={(e) => setOnlyMyCenter(e.target.checked)}
                                        />
                                        Solo su centro
                                    </label>
                                )}
                            </div>

                            {available.length === 0 ? (
                                <p className="text-center text-gray-500 py-8">
                                    No hay grupos disponibles
                                    {onlyMyCenter ? ' en su centro' : ''}. Puede que ya esté inscrito
                                    en todos, o que falte desplegar actividades este curso.
                                </p>
                            ) : (
                                <div className="rounded-lg border border-gray-200 divide-y max-h-80 overflow-y-auto">
                                    {available.map(({ group, activity, center, full, ageMismatch }) => {
                                        const meta = ACTIVITY_TYPES[activity!.type];
                                        const mode = group.billing_mode ?? activity!.billing_mode;
                                        const price =
                                            mode === 'monthly'
                                                ? (group.price_month ?? activity!.default_price_month)
                                                : (group.price_one_off ??
                                                  activity!.default_price_one_off);
                                        return (
                                            <label
                                                key={group.id}
                                                className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer"
                                            >
                                                <input
                                                    type="checkbox"
                                                    className="mt-1"
                                                    checked={selected.has(group.id)}
                                                    onChange={() => toggle(group.id)}
                                                />
                                                <span
                                                    className="w-1 self-stretch rounded-full shrink-0"
                                                    style={{
                                                        backgroundColor: group.color ?? meta.color,
                                                    }}
                                                />
                                                <span className="flex-1 min-w-0">
                                                    <span className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-medium text-gray-900">
                                                            {group.name}
                                                        </span>
                                                        {full && (
                                                            <span className="chip bg-amber-50 text-amber-700">
                                                                Completo — lista de espera
                                                            </span>
                                                        )}
                                                        {ageMismatch && (
                                                            <span className="chip bg-red-50 text-red-700">
                                                                Fuera de edad
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="block text-sm text-gray-500 mt-0.5">
                                                        {center?.name} ·{' '}
                                                        {formatWeekdays(group.weekdays)} ·{' '}
                                                        {formatTimeRange(
                                                            group.time_start,
                                                            group.time_end
                                                        )}
                                                    </span>
                                                </span>
                                                <span className="text-right shrink-0">
                                                    <span className="block font-medium text-gray-900 text-sm">
                                                        {formatPrice(price, mode)}
                                                    </span>
                                                    <span className="block text-xs text-gray-500 flex items-center gap-1 justify-end">
                                                        <Users className="w-3 h-3" />
                                                        {group.current_enrollment ?? 0}
                                                        {group.max_capacity
                                                            ? `/${group.max_capacity}`
                                                            : ''}
                                                    </span>
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}

                            {[...selected].some(
                                (id) => available.find((r) => r.group.id === id)?.ageMismatch
                            ) && (
                                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800 flex gap-2">
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                    Has seleccionado alguna actividad fuera del rango de edad. Se
                                    permite, pero revísalo.
                                </div>
                            )}

                            {error && (
                                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                                    {error}
                                </div>
                            )}

                            <div className="flex gap-3">
                                <button className="btn-secondary flex-1" onClick={onClose}>
                                    Cancelar
                                </button>
                                <button
                                    className="btn-primary flex-1"
                                    disabled={saving || selected.size === 0}
                                    onClick={handleSubmit}
                                >
                                    {saving ? (
                                        <span className="flex items-center justify-center gap-2">
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            Inscribiendo…
                                        </span>
                                    ) : (
                                        `Inscribir en ${selected.size} actividad${selected.size === 1 ? '' : 'es'}`
                                    )}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
