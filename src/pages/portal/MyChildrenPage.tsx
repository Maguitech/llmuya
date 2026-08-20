import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Loader2,
    CalendarDays,
    Receipt,
    Check,
    X,
    Clock,
    FileText,
    CreditCard,
    AlertTriangle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import {
    ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import { getAge } from '../../utils/ageUtils';
import type {
    Child,
    Enrollment,
    ActivityGroup,
    Activity,
    Center,
    DailyAttendance,
    Invoice,
    Family,
    AttendanceStatus,
} from '../../types';

const eur = (n: number) =>
    new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n ?? 0);

const ATTENDANCE_META: Record<
    AttendanceStatus,
    { label: string; icon: typeof Check; className: string }
> = {
    present: { label: 'Present', icon: Check, className: 'text-teal-600' },
    absent: { label: 'Absent', icon: X, className: 'text-red-500' },
    late: { label: 'Tard', icon: Clock, className: 'text-amber-500' },
    excused: { label: 'Justificada', icon: FileText, className: 'text-slate-500' },
    early_pickup: { label: 'Recollida anticipada', icon: Clock, className: 'text-slate-500' },
    pending: { label: 'Pendent', icon: Clock, className: 'text-gray-300' },
};

/**
 * Portal de familias.
 *
 * Consulta sus propios datos en lugar de leer del store: el store lo llena
 * MainLayout con consultas por organización, que la RLS no deja hacer a un
 * usuario con rol `parent`. Aquí todo pasa por `is_parent_of_child()`.
 */
export function MyChildrenPage() {
    const { user } = useAuth();

    const [family, setFamily] = useState<Family | null>(null);
    const [children, setChildren] = useState<Child[]>([]);
    const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
    const [groups, setGroups] = useState<ActivityGroup[]>([]);
    const [activities, setActivities] = useState<Activity[]>([]);
    const [centers, setCenters] = useState<Center[]>([]);
    const [attendance, setAttendance] = useState<DailyAttendance[]>([]);
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        if (!user) return;
        setLoading(true);
        setError(null);
        try {
            const { data: fam } = await supabase
                .from('families')
                .select('*')
                .eq('user_id', user.id)
                .maybeSingle();
            setFamily((fam ?? null) as Family | null);

            const { data: kids, error: kidsErr } = await supabase.from('children').select('*');
            if (kidsErr) throw kidsErr;
            const childList = (kids ?? []) as Child[];
            setChildren(childList);

            if (childList.length === 0) {
                setLoading(false);
                return;
            }

            const { data: enr } = await supabase.from('enrollments').select('*');
            const enrList = (enr ?? []) as Enrollment[];
            setEnrollments(enrList);

            const groupIds = [...new Set(enrList.map((e) => e.activity_group_id))];
            if (groupIds.length > 0) {
                const { data: grp } = await supabase
                    .from('activity_groups')
                    .select('*')
                    .in('id', groupIds);
                const grpList = (grp ?? []) as ActivityGroup[];
                setGroups(grpList);

                const [act, cen] = await Promise.all([
                    supabase
                        .from('activities')
                        .select('*')
                        .in('id', [...new Set(grpList.map((g) => g.activity_id))]),
                    supabase
                        .from('centers')
                        .select('*')
                        .in('id', [...new Set(grpList.map((g) => g.center_id))]),
                ]);
                setActivities((act.data ?? []) as Activity[]);
                setCenters((cen.data ?? []) as Center[]);
            }

            // Últimas cuatro semanas de asistencia
            const since = new Date();
            since.setDate(since.getDate() - 28);
            const sinceISO = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`;
            const { data: att } = await supabase
                .from('daily_attendance')
                .select('*')
                .gte('date', sinceISO)
                .order('date', { ascending: false });
            setAttendance((att ?? []) as DailyAttendance[]);

            const { data: inv } = await supabase
                .from('invoices')
                .select('*')
                .order('issue_date', { ascending: false });
            setInvoices((inv ?? []) as Invoice[]);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'No hem pogut carregar les vostres dades');
        } finally {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        void load();
    }, [load]);

    /** Asistencia agrupada por inscripción, para el resumen de cada actividad. */
    const attendanceByEnrollment = useMemo(() => {
        const map = new Map<string, DailyAttendance[]>();
        for (const a of attendance) {
            map.set(a.enrollment_id, [...(map.get(a.enrollment_id) ?? []), a]);
        }
        return map;
    }, [attendance]);

    if (loading) {
        return (
            <div className="flex justify-center py-20 text-gray-400">
                <Loader2 className="w-6 h-6 animate-spin" />
            </div>
        );
    }

    const pendingInvoices = invoices.filter((i) => i.status !== 'paid');

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-2xl font-bold text-gray-900">Els meus infants</h1>
                {family && (
                    <p className="text-sm text-gray-500 mt-1">{family.primary_contact_name}</p>
                )}
            </header>

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {family && !family.iban && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800 flex gap-2">
                    <CreditCard className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                        No tenim les vostres dades de domiciliació. Escriviu-nos per
                        completar-les i que els rebuts es puguin cobrar amb normalitat.
                    </span>
                </div>
            )}

            {children.length === 0 ? (
                <div className="card text-center py-12">
                    <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                        Encara no hi ha cap infant associat al vostre compte.
                    </p>
                    <p className="text-sm text-gray-400 mt-1">
                        Si acabeu de fer la inscripció, l'equip de Llumya l'ha de revisar abans.
                    </p>
                </div>
            ) : (
                children.map((child) => {
                    const rows = enrollments
                        .filter((e) => e.child_id === child.id && e.status !== 'cancelled')
                        .map((e) => {
                            const group = groups.find((g) => g.id === e.activity_group_id);
                            const activity = activities.find((a) => a.id === group?.activity_id);
                            const center = centers.find((c) => c.id === e.center_id);
                            return { enrollment: e, group, activity, center };
                        })
                        .filter((r) => r.activity);

                    const monthly = rows
                        .filter((r) => r.enrollment.billing_mode === 'monthly')
                        .reduce((s, r) => s + Number(r.enrollment.unit_price ?? 0), 0);

                    return (
                        <section key={child.id} className="space-y-3">
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                <h2 className="text-lg font-semibold text-gray-900">
                                    {child.first_name} {child.last_name}
                                </h2>
                                <span className="text-sm text-gray-500">
                                    {getAge(child.birth_date)} anys
                                    {child.grade && ` · ${child.grade}`}
                                </span>
                                {monthly > 0 && (
                                    <span className="text-sm text-gray-500 sm:ml-auto">
                                        {eur(monthly)}/mes en total
                                    </span>
                                )}
                            </div>

                            {rows.length === 0 ? (
                                <div className="card text-sm text-gray-500">
                                    Aquest curs no té cap activitat activa.
                                </div>
                            ) : (
                                <div className="grid gap-3 md:grid-cols-2">
                                    {rows.map(({ enrollment, group, activity, center }) => {
                                        const meta = ACTIVITY_TYPES[activity!.type];
                                        const att = attendanceByEnrollment.get(enrollment.id) ?? [];
                                        const present = att.filter(
                                            (a) => a.status === 'present' || a.status === 'late'
                                        ).length;
                                        return (
                                            <article key={enrollment.id} className="card">
                                                <div className="flex items-start gap-3">
                                                    <span
                                                        className="w-1.5 self-stretch rounded-full shrink-0"
                                                        style={{
                                                            backgroundColor:
                                                                group?.color ?? meta.color,
                                                        }}
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <h3 className="font-medium text-gray-900">
                                                            {activity!.name}
                                                        </h3>
                                                        <p className="text-sm text-gray-500 mt-0.5">
                                                            {center?.name}
                                                            {group?.weekdays?.length ? (
                                                                <>
                                                                    {' · '}
                                                                    {formatWeekdays(group.weekdays)}{' '}
                                                                    {formatTimeRange(
                                                                        group.time_start,
                                                                        group.time_end
                                                                    )}
                                                                </>
                                                            ) : null}
                                                        </p>

                                                        {enrollment.status === 'waitlist' && (
                                                            <span className="chip bg-amber-50 text-amber-700 mt-2">
                                                                En llista d'espera
                                                            </span>
                                                        )}

                                                        <div className="flex items-center justify-between mt-3">
                                                            <span className="text-sm font-medium text-gray-900">
                                                                {formatPrice(
                                                                    enrollment.unit_price,
                                                                    enrollment.billing_mode
                                                                )}
                                                            </span>
                                                            {att.length > 0 && (
                                                                <span className="text-xs text-gray-500">
                                                                    {present}/{att.length} assistències
                                                                    (4 setmanes)
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Últimas sesiones */}
                                                        {att.length > 0 && (
                                                            <ul className="mt-3 pt-3 border-t border-gray-100 space-y-1">
                                                                {att.slice(0, 4).map((a) => {
                                                                    const m =
                                                                        ATTENDANCE_META[a.status];
                                                                    const Icon = m.icon;
                                                                    return (
                                                                        <li
                                                                            key={a.id}
                                                                            className="flex items-center gap-2 text-xs text-gray-500"
                                                                        >
                                                                            <Icon
                                                                                className={`w-3.5 h-3.5 ${m.className}`}
                                                                            />
                                                                            <span>{a.date}</span>
                                                                            <span className="text-gray-400">
                                                                                {m.label}
                                                                            </span>
                                                                        </li>
                                                                    );
                                                                })}
                                                            </ul>
                                                        )}
                                                    </div>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    );
                })
            )}

            {/* Recibos */}
            {invoices.length > 0 && (
                <section>
                    <h2 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
                        <Receipt className="w-5 h-5 text-gray-400" />
                        Rebuts
                        {pendingInvoices.length > 0 && (
                            <span className="chip bg-amber-50 text-amber-700">
                                {pendingInvoices.length} pendent
                                {pendingInvoices.length === 1 ? '' : 's'}
                            </span>
                        )}
                    </h2>
                    <div className="card p-0 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-gray-50 border-b border-gray-200">
                                    <tr className="text-left text-gray-500">
                                        <th className="px-4 py-3 font-medium">Número</th>
                                        <th className="px-4 py-3 font-medium">Data</th>
                                        <th className="px-4 py-3 font-medium text-right">Import</th>
                                        <th className="px-4 py-3 font-medium">Estat</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {invoices.map((inv) => (
                                        <tr key={inv.id} className="hover:bg-gray-50">
                                            <td className="px-4 py-2.5 font-mono text-xs text-gray-900">
                                                {inv.invoice_number}
                                            </td>
                                            <td className="px-4 py-2.5 text-gray-600">
                                                {inv.issue_date}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-medium text-gray-900">
                                                {eur(Number(inv.total))}
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <span
                                                    className={`chip ${
                                                        inv.status === 'paid'
                                                            ? 'bg-teal-50 text-teal-700'
                                                            : 'bg-amber-50 text-amber-700'
                                                    }`}
                                                >
                                                    {inv.status === 'paid' ? 'Pagat' : 'Pendent'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            )}

            {children.length > 0 && attendance.length === 0 && (
                <p className="text-sm text-gray-400 flex items-center gap-2">
                    <CalendarDays className="w-4 h-4" />
                    Encara no hi ha registres d'assistència.
                </p>
            )}
        </div>
    );
}
