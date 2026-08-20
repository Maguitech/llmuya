import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Building2, Cake, School, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { EnrollChildModal } from '../../components/enrollment/EnrollChildModal';
import {
    ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import { getAge } from '../../utils/ageUtils';
import type { EnrollmentStatus } from '../../types';

const STATUS_LABELS: Record<EnrollmentStatus, { label: string; className: string }> = {
    pending: { label: 'Pendiente', className: 'bg-gray-100 text-gray-600' },
    approved: { label: 'Aprobada', className: 'bg-blue-50 text-blue-700' },
    confirmed: { label: 'Confirmada', className: 'bg-teal-50 text-teal-700' },
    active: { label: 'Activa', className: 'bg-teal-50 text-teal-700' },
    waitlist: { label: 'Lista de espera', className: 'bg-amber-50 text-amber-700' },
    cancelled: { label: 'Baja', className: 'bg-red-50 text-red-700' },
    completed: { label: 'Finalizada', className: 'bg-gray-100 text-gray-600' },
};

/** Ficha del niño con sus actividades del curso activo. */
export function ChildDetailPage() {
    const { id } = useParams<{ id: string }>();

    const child = useDataStore((s) => s.children.find((c) => c.id === id));
    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const enrollments = useDataStore((s) => s.enrollments);
    const updateEnrollment = useDataStore((s) => s.updateEnrollment);
    const getFamiliesByChildId = useDataStore((s) => s.getFamiliesByChildId);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const [enrolling, setEnrolling] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);

    const course = getCurrentCourse();

    const rows = useMemo(() => {
        if (!child) return [];
        return enrollments
            .filter((e) => e.child_id === child.id)
            .filter((e) => !course || e.course_id === course.id)
            .map((e) => {
                const group = activityGroups.find((g) => g.id === e.activity_group_id);
                const activity = activities.find((a) => a.id === group?.activity_id);
                const center = centers.find((c) => c.id === e.center_id);
                return { enrollment: e, group, activity, center };
            })
            .filter((r) => r.activity)
            .sort((a, b) => (a.activity?.name ?? '').localeCompare(b.activity?.name ?? '', 'es'));
    }, [child, enrollments, activityGroups, activities, centers, course]);

    const childFamilies = child ? getFamiliesByChildId(child.id) : [];

    if (!child) {
        return (
            <div className="card text-center py-12">
                <p className="text-gray-500">Niño no encontrado.</p>
                <Link to="/app/children" className="btn-secondary inline-flex mt-4">
                    Volver al listado
                </Link>
            </div>
        );
    }

    /** Da de baja una inscripción: no se borra, se marca para conservar el histórico. */
    async function cancelEnrollment(enrollmentId: string) {
        if (!confirm('¿Dar de baja esta inscripción? Dejará de facturarse.')) return;
        setBusy(enrollmentId);
        try {
            const today = new Date().toISOString().slice(0, 10);
            const { error } = await supabase
                .from('enrollments')
                .update({
                    status: 'cancelled',
                    cancelled_at: new Date().toISOString(),
                    end_date: today,
                })
                .eq('id', enrollmentId);
            if (error) throw error;
            updateEnrollment(enrollmentId, {
                status: 'cancelled',
                end_date: today,
                cancelled_at: new Date().toISOString(),
            });
        } catch (e) {
            alert(e instanceof Error ? e.message : 'Error al dar de baja');
        } finally {
            setBusy(null);
        }
    }

    const center = centers.find((c) => c.id === child.center_id);
    const monthlyTotal = rows
        .filter((r) => r.enrollment.status === 'confirmed' || r.enrollment.status === 'active')
        .filter((r) => r.enrollment.billing_mode === 'monthly')
        .reduce((sum, r) => sum + (r.enrollment.unit_price ?? 0), 0);

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                    <Link to="/app/children" className="text-gray-400 hover:text-gray-600 mt-1">
                        <ArrowLeft className="w-5 h-5" />
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900">
                            {child.first_name} {child.last_name}
                        </h1>
                        <p className="text-sm text-gray-500 mt-1 flex flex-wrap items-center gap-3">
                            <span className="flex items-center gap-1.5">
                                <Cake className="w-3.5 h-3.5" />
                                {getAge(child.birth_date)} años
                            </span>
                            {center && (
                                <span className="flex items-center gap-1.5">
                                    <Building2 className="w-3.5 h-3.5" />
                                    {center.name}
                                </span>
                            )}
                            {child.grade && (
                                <span className="flex items-center gap-1.5">
                                    <School className="w-3.5 h-3.5" />
                                    {child.grade}
                                </span>
                            )}
                        </p>
                    </div>
                </div>
                <Link to={`/app/children/${child.id}/edit`} className="btn-secondary flex items-center gap-2">
                    <Pencil className="w-4 h-4" />
                    Editar
                </Link>
            </header>

            {childFamilies.length > 0 && (
                <section className="card">
                    <h2 className="font-semibold text-gray-900 mb-3">Familia</h2>
                    <ul className="space-y-2 text-sm">
                        {childFamilies.map((f) => (
                            <li key={f.id} className="flex flex-wrap gap-x-4 gap-y-1 text-gray-600">
                                <span className="font-medium text-gray-900">
                                    {f.primary_contact_name}
                                </span>
                                {f.phone1 && <span>{f.phone1}</span>}
                                {f.email && <span>{f.email}</span>}
                                {!f.iban && (
                                    <span className="chip bg-amber-50 text-amber-700">
                                        Sin domiciliación
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <h2 className="font-semibold text-gray-900">
                        Actividades{course && ` · ${course.name}`}
                        {monthlyTotal > 0 && (
                            <span className="ml-2 text-sm font-normal text-gray-500">
                                {formatPrice(monthlyTotal, 'monthly')} en total
                            </span>
                        )}
                    </h2>
                    <button
                        className="btn-primary flex items-center gap-2 text-sm"
                        onClick={() => setEnrolling(true)}
                    >
                        <Plus className="w-4 h-4" />
                        Inscribir
                    </button>
                </div>

                {rows.length === 0 ? (
                    <div className="card text-center py-10">
                        <p className="text-gray-500 mb-4">
                            No está inscrito en ninguna actividad este curso.
                        </p>
                        <button className="btn-primary" onClick={() => setEnrolling(true)}>
                            Inscribir en una actividad
                        </button>
                    </div>
                ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                        {rows.map(({ enrollment, group, activity, center: c }) => {
                            const meta = ACTIVITY_TYPES[activity!.type];
                            const status = STATUS_LABELS[enrollment.status];
                            const cancelled = enrollment.status === 'cancelled';
                            return (
                                <article
                                    key={enrollment.id}
                                    className={`card ${cancelled ? 'opacity-60' : ''}`}
                                >
                                    <div className="flex items-start gap-3">
                                        <span
                                            className="w-1.5 self-stretch rounded-full shrink-0"
                                            style={{ backgroundColor: group?.color ?? meta.color }}
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-2">
                                                <h3 className="font-medium text-gray-900">
                                                    {activity!.name}
                                                </h3>
                                                <span className={`chip ${status.className} shrink-0`}>
                                                    {status.label}
                                                </span>
                                            </div>
                                            <p className="text-sm text-gray-500 mt-1">
                                                {c?.name}
                                                {group && (
                                                    <>
                                                        {' · '}
                                                        {formatWeekdays(group.weekdays)}{' '}
                                                        {formatTimeRange(
                                                            group.time_start,
                                                            group.time_end
                                                        )}
                                                    </>
                                                )}
                                            </p>
                                            <div className="flex items-center justify-between mt-3">
                                                <span className="text-sm font-medium text-gray-900">
                                                    {formatPrice(
                                                        enrollment.unit_price,
                                                        enrollment.billing_mode
                                                    )}
                                                </span>
                                                {!cancelled && (
                                                    <button
                                                        className="text-sm text-red-600 hover:text-red-700 flex items-center gap-1 disabled:opacity-50"
                                                        disabled={busy === enrollment.id}
                                                        onClick={() =>
                                                            cancelEnrollment(enrollment.id)
                                                        }
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                        Dar de baja
                                                    </button>
                                                )}
                                            </div>
                                            {enrollment.end_date && (
                                                <p className="text-xs text-gray-400 mt-2">
                                                    Baja el {enrollment.end_date}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            {enrolling && <EnrollChildModal child={child} onClose={() => setEnrolling(false)} />}
        </div>
    );
}
