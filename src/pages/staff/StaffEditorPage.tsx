import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, Loader2, ShieldAlert } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import { formatWeekdays, formatTimeRange } from '../../lib/activityTypes';
import type { Staff, StaffAssignment, UserRole } from '../../types';

type FormState = Pick<
    Staff,
    | 'full_name'
    | 'email'
    | 'phone'
    | 'dni'
    | 'role'
    | 'employment_type'
    | 'start_date'
    | 'sex_offender_certificate_date'
    | 'notes'
    | 'is_active'
>;

const ROLES: { value: UserRole; label: string; hint: string }[] = [
    { value: 'monitor', label: 'Monitor', hint: 'Pasa lista y ve sus grupos' },
    { value: 'coordinator', label: 'Coordinador', hint: 'Acceso completo de gestión' },
    { value: 'admin', label: 'Administrador', hint: 'Acceso completo, incluida facturación' },
    { value: 'kitchen_staff', label: 'Cocina', hint: 'Listados de servicio' },
    { value: 'driver', label: 'Conductor', hint: 'Listados de transporte' },
];

function emptyForm(): FormState {
    return {
        full_name: '',
        email: '',
        phone: '',
        dni: '',
        role: 'monitor',
        employment_type: '',
        start_date: '',
        sex_offender_certificate_date: '',
        notes: '',
        is_active: true,
    };
}

/** Ficha de una persona del equipo y sus grupos asignados. */
export function StaffEditorPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { user } = useAuth();

    const staff = useDataStore((s) => s.staff);
    const addStaff = useDataStore((s) => s.addStaff);
    const updateStaff = useDataStore((s) => s.updateStaff);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const activities = useDataStore((s) => s.activities);
    const centers = useDataStore((s) => s.centers);
    const staffAssignments = useDataStore((s) => s.staffAssignments);
    const setStaffAssignments = useDataStore((s) => s.setStaffAssignments);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const isNew = !id || id === 'new';
    const existing = useMemo(() => staff.find((s) => s.id === id), [staff, id]);
    const course = getCurrentCourse();

    const [form, setForm] = useState<FormState>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [savingGroups, setSavingGroups] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (existing) {
            setForm({
                full_name: existing.full_name,
                email: existing.email ?? '',
                phone: existing.phone ?? '',
                dni: existing.dni ?? '',
                role: existing.role,
                employment_type: existing.employment_type ?? '',
                start_date: existing.start_date ?? '',
                sex_offender_certificate_date: existing.sex_offender_certificate_date ?? '',
                notes: existing.notes ?? '',
                is_active: existing.is_active,
            });
        }
    }, [existing]);

    /** Grupos del curso activo, para asignar. */
    const groups = useMemo(() => {
        if (!course) return [];
        return activityGroups
            .filter((g) => g.course_id === course.id && g.status !== 'cancelled')
            .map((g) => ({
                group: g,
                activity: activities.find((a) => a.id === g.activity_id),
                center: centers.find((c) => c.id === g.center_id),
            }))
            .sort(
                (a, b) =>
                    (a.center?.name ?? '').localeCompare(b.center?.name ?? '', 'es') ||
                    a.group.name.localeCompare(b.group.name, 'es')
            );
    }, [course, activityGroups, activities, centers]);

    const assigned = useMemo(
        () => new Set(staffAssignments.filter((a) => a.staff_id === id).map((a) => a.activity_group_id)),
        [staffAssignments, id]
    );

    function set<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!user?.organization_id) {
            setError('Tu usuario no tiene organización asignada.');
            return;
        }
        if (!form.full_name.trim()) {
            setError('El nombre es obligatorio.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            // Postgres rechaza '' en columnas date.
            const payload = {
                ...form,
                organization_id: user.organization_id,
                email: form.email?.trim() ? form.email.trim().toLowerCase() : null,
                start_date: form.start_date || null,
                sex_offender_certificate_date: form.sex_offender_certificate_date || null,
            };

            const query = isNew
                ? supabase.from('staff').insert(payload).select().single()
                : supabase.from('staff').update(payload).eq('id', id).select().single();

            const { data, error: dbError } = await query;
            if (dbError) throw dbError;

            const saved = data as Staff;
            if (isNew) addStaff(saved);
            else updateStaff(id!, saved);

            navigate(isNew ? `/app/staff/${saved.id}` : '/app/staff');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al guardar');
        } finally {
            setSaving(false);
        }
    }

    /** Asigna o quita un grupo. Es lo que decide qué ve el monitor al pasar lista. */
    async function toggleGroup(groupId: string, courseId: string) {
        if (isNew) return;
        setSavingGroups(true);
        setError(null);
        try {
            if (assigned.has(groupId)) {
                const { error: dbError } = await supabase
                    .from('staff_assignments')
                    .delete()
                    .eq('staff_id', id)
                    .eq('activity_group_id', groupId);
                if (dbError) throw dbError;
            } else {
                const { error: dbError } = await supabase.from('staff_assignments').insert({
                    staff_id: id,
                    activity_group_id: groupId,
                    course_id: courseId,
                    role: form.role,
                });
                if (dbError) throw dbError;
            }
            const { data } = await supabase.from('staff_assignments').select('*');
            setStaffAssignments((data ?? []) as StaffAssignment[]);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al asignar el grupo');
        } finally {
            setSavingGroups(false);
        }
    }

    return (
        <div className="space-y-6 max-w-3xl">
            <header className="flex items-center gap-3">
                <Link to="/app/staff" className="text-gray-400 hover:text-gray-600">
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <h1 className="text-2xl font-bold text-gray-900">
                    {isNew ? 'Nueva persona' : form.full_name || 'Editar'}
                </h1>
            </header>

            <form onSubmit={handleSubmit} className="space-y-6">
                <section className="card space-y-4">
                    <h2 className="font-semibold text-gray-900">Datos</h2>
                    <div>
                        <label className="label">Nombre y apellidos *</label>
                        <input
                            className="input"
                            value={form.full_name}
                            onChange={(e) => set('full_name', e.target.value)}
                            required
                        />
                    </div>
                    <div className="grid sm:grid-cols-3 gap-4">
                        <div>
                            <label className="label">Correo electrónico</label>
                            <input
                                type="email"
                                className="input"
                                value={form.email ?? ''}
                                onChange={(e) => set('email', e.target.value)}
                            />
                            <p className="text-xs text-gray-500 mt-1">
                                Imprescindible para poder invitarle.
                            </p>
                        </div>
                        <div>
                            <label className="label">Teléfono</label>
                            <input
                                className="input"
                                value={form.phone ?? ''}
                                onChange={(e) => set('phone', e.target.value)}
                            />
                        </div>
                        <div>
                            <label className="label">DNI/NIE</label>
                            <input
                                className="input"
                                value={form.dni ?? ''}
                                onChange={(e) => set('dni', e.target.value)}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="label">Rol *</label>
                        <div className="space-y-2">
                            {ROLES.map((r) => (
                                <label
                                    key={r.value}
                                    className="flex items-start gap-3 cursor-pointer text-sm"
                                >
                                    <input
                                        type="radio"
                                        name="role"
                                        className="mt-1"
                                        checked={form.role === r.value}
                                        onChange={() => set('role', r.value)}
                                    />
                                    <span>
                                        <span className="font-medium text-gray-900">{r.label}</span>
                                        <span className="text-gray-500"> — {r.hint}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="card space-y-4">
                    <h2 className="font-semibold text-gray-900">Contrato y documentación</h2>
                    <div className="grid sm:grid-cols-3 gap-4">
                        <div>
                            <label className="label">Tipo</label>
                            <input
                                className="input"
                                value={form.employment_type ?? ''}
                                onChange={(e) => set('employment_type', e.target.value)}
                                placeholder="Parcial"
                            />
                        </div>
                        <div>
                            <label className="label">Alta</label>
                            <input
                                type="date"
                                className="input"
                                value={form.start_date ?? ''}
                                onChange={(e) => set('start_date', e.target.value)}
                            />
                        </div>
                        <div>
                            <label className="label">Certificado delitos sexuales</label>
                            <input
                                type="date"
                                className="input"
                                value={form.sex_offender_certificate_date ?? ''}
                                onChange={(e) =>
                                    set('sex_offender_certificate_date', e.target.value)
                                }
                            />
                        </div>
                    </div>
                    {!form.sex_offender_certificate_date && (
                        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 flex gap-2">
                            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                            Sin la fecha del certificado de delitos de naturaleza sexual. Es
                            obligatorio para trabajar con menores y conviene tenerlo registrado.
                        </p>
                    )}
                    <div>
                        <label className="label">Notas internas</label>
                        <textarea
                            className="input min-h-20"
                            value={form.notes ?? ''}
                            onChange={(e) => set('notes', e.target.value)}
                        />
                    </div>
                    <label className="flex items-center gap-3 text-sm text-gray-700 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={form.is_active}
                            onChange={(e) => set('is_active', e.target.checked)}
                        />
                        En activo
                    </label>
                </section>

                {error && (
                    <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                        {error}
                    </div>
                )}

                <div className="flex gap-3">
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => navigate('/app/staff')}
                    >
                        Cancelar
                    </button>
                    <button type="submit" className="btn-primary flex items-center gap-2" disabled={saving}>
                        {saving ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Save className="w-4 h-4" />
                        )}
                        Guardar
                    </button>
                </div>
            </form>

            {/* Grupos: fuera del formulario porque se guardan al instante */}
            {!isNew && (
                <section className="card">
                    <h2 className="font-semibold text-gray-900 mb-1">
                        Grupos asignados{course && ` · ${course.name}`}
                    </h2>
                    <p className="text-sm text-gray-500 mb-4">
                        Determina qué grupos ve esta persona al pasar lista. Los cambios se guardan
                        al momento.
                    </p>

                    {groups.length === 0 ? (
                        <p className="text-sm text-gray-500">
                            No hay grupos este curso.{' '}
                            <Link to="/app/activities" className="underline">
                                Despliega alguna actividad
                            </Link>{' '}
                            primero.
                        </p>
                    ) : (
                        <div className="rounded-lg border border-gray-200 divide-y max-h-96 overflow-y-auto">
                            {groups.map(({ group, activity, center }) => (
                                <label
                                    key={group.id}
                                    className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                                >
                                    <input
                                        type="checkbox"
                                        checked={assigned.has(group.id)}
                                        disabled={savingGroups}
                                        onChange={() => toggleGroup(group.id, group.course_id)}
                                    />
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-sm font-medium text-gray-900 truncate">
                                            {group.name}
                                        </span>
                                        <span className="block text-xs text-gray-500">
                                            {center?.name}
                                            {group.weekdays?.length
                                                ? ` · ${formatWeekdays(group.weekdays)} ${formatTimeRange(group.time_start, group.time_end)}`
                                                : ' · sin horario'}
                                        </span>
                                    </span>
                                    {activity && (
                                        <span className="text-xs text-gray-400 shrink-0">
                                            {activity.name}
                                        </span>
                                    )}
                                </label>
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
