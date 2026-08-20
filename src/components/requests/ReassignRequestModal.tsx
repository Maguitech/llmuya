import { useMemo, useState } from 'react';
import { X, Loader2, Users, AlertTriangle, Shuffle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import {
    ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import { getAge } from '../../utils/ageUtils';
import type { EnrollmentRequest } from '../../types';

interface Props {
    request: EnrollmentRequest;
    onClose: () => void;
    onSaved: () => void;
}

/**
 * Reasigna una solicitud a otro centro, actividad u horario antes de aprobarla.
 *
 * Se cambia lo solicitado, no la inscripción: mientras la solicitud siga
 * pendiente todavía no existe ni el niño ni el alta. Al aprobar, el alta se
 * creará ya con los grupos corregidos, así que no hay que dar de alta primero
 * y mover después.
 */
export function ReassignRequestModal({ request, onClose, onSaved }: Props) {
    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const course = getCurrentCourse();
    const age = getAge(request.child_birth_date);

    const [centerId, setCenterId] = useState(request.center_id ?? '');
    const [selected, setSelected] = useState<Set<string>>(
        () => new Set(request.requested_group_ids ?? [])
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    /** Grupos abiertos del centro elegido en el curso activo. */
    const groups = useMemo(() => {
        if (!course || !centerId) return [];
        return activityGroups
            .filter((g) => g.course_id === course.id && g.center_id === centerId)
            .filter((g) => g.status !== 'cancelled' && g.status !== 'finished')
            .map((g) => {
                const activity = activities.find((a) => a.id === g.activity_id);
                const capacity = g.max_capacity ?? 0;
                const full = capacity > 0 && (g.current_enrollment ?? 0) >= capacity;
                const minAge = g.age_min ?? activity?.age_min;
                const maxAge = g.age_max ?? activity?.age_max;
                const ageMismatch =
                    (minAge != null && age < minAge) || (maxAge != null && age > maxAge);
                return { group: g, activity, full, ageMismatch };
            })
            .filter((r) => r.activity)
            .sort((a, b) => a.group.name.localeCompare(b.group.name, 'es'));
    }, [course, centerId, activityGroups, activities, age]);

    /** Al cambiar de centro se vacía la selección: los grupos son de otro sitio. */
    function handleCenterChange(id: string) {
        setCenterId(id);
        setSelected(new Set());
    }

    function toggle(id: string) {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    async function handleSave() {
        if (!centerId) {
            setError('Elige un centro.');
            return;
        }
        if (selected.size === 0) {
            setError('Selecciona al menos una actividad.');
            return;
        }
        setSaving(true);
        setError(null);
        try {
            const { error: dbError } = await supabase
                .from('enrollment_requests')
                .update({
                    center_id: centerId,
                    course_id: course?.id ?? null,
                    requested_group_ids: [...selected],
                })
                .eq('id', request.id);
            if (dbError) throw dbError;
            onSaved();
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al reasignar');
        } finally {
            setSaving(false);
        }
    }

    const originalCenter = centers.find((c) => c.id === request.center_id);
    const changedCenter = centerId !== request.center_id;

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto animate-slideIn">
                <div className="flex items-start justify-between p-4 sm:p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
                    <div>
                        <h2 className="text-lg font-semibold text-gray-900">Reasignar solicitud</h2>
                        <p className="text-sm text-gray-500 mt-1">
                            {request.child_first_name} {request.child_last_name} · {age} años
                            {request.child_grade ? ` · ${request.child_grade}` : ''}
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
                            <div>
                                <label className="label">Centro</label>
                                <select
                                    className="input"
                                    value={centerId}
                                    onChange={(e) => handleCenterChange(e.target.value)}
                                >
                                    <option value="">— Elegir centro —</option>
                                    {centers
                                        .filter((c) => c.is_active)
                                        .map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name}
                                                {c.city ? ` · ${c.city}` : ''}
                                            </option>
                                        ))}
                                </select>
                                {changedCenter && originalCenter && (
                                    <p className="text-xs text-amber-700 mt-1">
                                        La familia pidió {originalCenter.name}. Conviene avisarle
                                        del cambio con el botón de mensaje.
                                    </p>
                                )}
                            </div>

                            {centerId && (
                                <div>
                                    <label className="label">
                                        Actividades y horarios ({selected.size})
                                    </label>
                                    {groups.length === 0 ? (
                                        <p className="text-sm text-gray-500">
                                            Este centro no tiene grupos abiertos este curso.
                                        </p>
                                    ) : (
                                        <div className="rounded-lg border border-gray-200 divide-y max-h-72 overflow-y-auto">
                                            {groups.map(({ group, activity, full, ageMismatch }) => {
                                                const meta = ACTIVITY_TYPES[activity!.type];
                                                const wasRequested = (
                                                    request.requested_group_ids ?? []
                                                ).includes(group.id);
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
                                                                backgroundColor:
                                                                    group.color ?? meta.color,
                                                            }}
                                                        />
                                                        <span className="flex-1 min-w-0">
                                                            <span className="flex flex-wrap items-center gap-2">
                                                                <span className="font-medium text-gray-900">
                                                                    {group.name}
                                                                </span>
                                                                {wasRequested && (
                                                                    <span className="chip bg-blue-50 text-blue-700">
                                                                        Pedido
                                                                    </span>
                                                                )}
                                                                {full && (
                                                                    <span className="chip bg-amber-50 text-amber-700">
                                                                        Completo
                                                                    </span>
                                                                )}
                                                                {ageMismatch && (
                                                                    <span className="chip bg-red-50 text-red-700">
                                                                        Fuera de edad
                                                                    </span>
                                                                )}
                                                            </span>
                                                            <span className="block text-sm text-gray-500 mt-0.5">
                                                                {group.weekdays?.length
                                                                    ? `${formatWeekdays(group.weekdays)} ${formatTimeRange(group.time_start, group.time_end)}`
                                                                    : 'Sin horario asignado'}
                                                            </span>
                                                        </span>
                                                        <span className="text-right shrink-0">
                                                            <span className="block text-sm font-medium text-gray-900">
                                                                {formatPrice(
                                                                    group.price_month ??
                                                                        activity!.default_price_month,
                                                                    group.billing_mode ??
                                                                        activity!.billing_mode
                                                                )}
                                                            </span>
                                                            <span className="flex items-center gap-1 justify-end text-xs text-gray-500">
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
                                </div>
                            )}

                            <p className="text-sm text-gray-500 flex gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-gray-400" />
                                Esto cambia lo que la familia solicitó. El alta se creará con estos
                                grupos cuando pulses «Aprobar».
                            </p>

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
                                    className="btn-primary flex-1 flex items-center justify-center gap-2"
                                    disabled={saving || selected.size === 0}
                                    onClick={handleSave}
                                >
                                    {saving ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Shuffle className="w-4 h-4" />
                                    )}
                                    Guardar reasignación
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
