import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    CalendarDays,
    Check,
    X,
    Clock,
    FileText,
    Loader2,
    Users,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { ACTIVITY_TYPES, formatTimeRange } from '../../lib/activityTypes';
import type { AttendanceStatus, DailyAttendance, Weekday } from '../../types';

/** Fecha local en formato ISO, sin pasar por UTC. */
function toISO(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
    ).padStart(2, '0')}`;
}

/** Parseo seguro: `new Date('2026-10-05')` se interpreta como UTC y en España resta un día. */
function fromISO(s: string): Date {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
}

/** Día ISO de la semana: 1 = lunes … 7 = domingo. */
function isoWeekday(d: Date): Weekday {
    return ((d.getDay() + 6) % 7 + 1) as Weekday;
}

const STATUSES: { value: AttendanceStatus; label: string; icon: typeof Check; className: string }[] =
    [
        { value: 'present', label: 'Presente', icon: Check, className: 'bg-teal-600' },
        { value: 'absent', label: 'Ausente', icon: X, className: 'bg-red-500' },
        { value: 'late', label: 'Tarde', icon: Clock, className: 'bg-amber-500' },
        { value: 'excused', label: 'Justificada', icon: FileText, className: 'bg-slate-500' },
    ];

/**
 * Pasar lista. Muestra los grupos que tienen sesión el día elegido y permite
 * marcar a cada niño.
 *
 * La asistencia es dato volátil: se consulta aquí por fecha en vez de vivir en
 * el store, que solo guarda lo que no cambia cada minuto.
 */
export function AttendancePage() {
    const [date, setDate] = useState(() => toISO(new Date()));
    const [centerFilter, setCenterFilter] = useState('all');
    const [records, setRecords] = useState<DailyAttendance[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const enrollments = useDataStore((s) => s.enrollments);
    const children = useDataStore((s) => s.children);
    const specialDays = useDataStore((s) => s.specialDays);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const course = getCurrentCourse();
    const weekday = isoWeekday(fromISO(date));

    /** Cierre del centro ese día (festivo, puente…). */
    const closure = useMemo(
        () =>
            specialDays.find(
                (s) =>
                    s.date === date &&
                    s.is_closed &&
                    (!s.center_id || centerFilter === 'all' || s.center_id === centerFilter)
            ),
        [specialDays, date, centerFilter]
    );

    /** Grupos con sesión ese día, con sus inscritos. */
    const sessions = useMemo(() => {
        if (!course) return [];
        return activityGroups
            .filter((g) => g.course_id === course.id)
            .filter((g) => g.status !== 'cancelled')
            .filter((g) => (g.weekdays ?? []).includes(weekday))
            .filter((g) => centerFilter === 'all' || g.center_id === centerFilter)
            .map((g) => {
                const activity = activities.find((a) => a.id === g.activity_id);
                const center = centers.find((c) => c.id === g.center_id);
                const roster = enrollments
                    .filter((e) => e.activity_group_id === g.id)
                    .filter((e) => e.status === 'confirmed' || e.status === 'active')
                    // Una inscripción solo cuenta si el día cae dentro de su alta y baja.
                    .filter((e) => e.start_date <= date && (!e.end_date || e.end_date >= date))
                    // Y si el niño asiste ese día concreto, cuando tiene días propios.
                    .filter((e) => !e.weekdays?.length || e.weekdays.includes(weekday))
                    .map((e) => ({ enrollment: e, child: children.find((c) => c.id === e.child_id) }))
                    .filter((r) => r.child)
                    .sort((a, b) =>
                        `${a.child!.last_name} ${a.child!.first_name}`.localeCompare(
                            `${b.child!.last_name} ${b.child!.first_name}`,
                            'es'
                        )
                    );
                return { group: g, activity, center, roster };
            })
            .filter((s) => s.activity && s.roster.length > 0)
            .sort(
                (a, b) =>
                    (a.center?.name ?? '').localeCompare(b.center?.name ?? '', 'es') ||
                    (a.group.time_start ?? '').localeCompare(b.group.time_start ?? '')
            );
    }, [course, activityGroups, activities, centers, enrollments, children, weekday, date, centerFilter]);

    const load = useCallback(async () => {
        setLoading(true);
        const { data, error: dbError } = await supabase
            .from('daily_attendance')
            .select('*')
            .eq('date', date);
        if (dbError) setError(dbError.message);
        else setRecords((data ?? []) as DailyAttendance[]);
        setLoading(false);
    }, [date]);

    useEffect(() => {
        void load();
    }, [load]);

    const byEnrollment = useMemo(
        () => new Map(records.map((r) => [r.enrollment_id, r])),
        [records]
    );

    async function mark(enrollmentId: string, groupId: string, status: AttendanceStatus) {
        setSaving(enrollmentId);
        setError(null);
        try {
            const existing = byEnrollment.get(enrollmentId);
            const payload = {
                enrollment_id: enrollmentId,
                activity_group_id: groupId,
                date,
                status,
                check_in_at:
                    status === 'present' || status === 'late' ? new Date().toISOString() : null,
            };

            // upsert sobre (enrollment_id, date): pasar lista dos veces no duplica.
            const { data, error: dbError } = await supabase
                .from('daily_attendance')
                .upsert(payload, { onConflict: 'enrollment_id,date' })
                .select()
                .single();
            if (dbError) throw dbError;

            const saved = data as DailyAttendance;
            setRecords((prev) =>
                existing
                    ? prev.map((r) => (r.id === saved.id ? saved : r))
                    : [...prev, saved]
            );
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al guardar la asistencia');
        } finally {
            setSaving(null);
        }
    }

    /** Marca presentes a todos los que aún no tienen estado. */
    async function markAllPresent(groupId: string, rows: typeof sessions[number]['roster']) {
        const pending = rows.filter((r) => !byEnrollment.get(r.enrollment.id));
        if (pending.length === 0) return;
        setSaving(groupId);
        try {
            const now = new Date().toISOString();
            const { data, error: dbError } = await supabase
                .from('daily_attendance')
                .upsert(
                    pending.map((r) => ({
                        enrollment_id: r.enrollment.id,
                        activity_group_id: groupId,
                        date,
                        status: 'present' as const,
                        check_in_at: now,
                    })),
                    { onConflict: 'enrollment_id,date' }
                )
                .select();
            if (dbError) throw dbError;
            setRecords((prev) => [...prev, ...((data ?? []) as DailyAttendance[])]);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al marcar el grupo');
        } finally {
            setSaving(null);
        }
    }

    function shiftDay(days: number) {
        const d = fromISO(date);
        d.setDate(d.getDate() + days);
        setDate(toISO(d));
    }

    const totalChildren = sessions.reduce((s, x) => s + x.roster.length, 0);
    const totalMarked = sessions.reduce(
        (s, x) => s + x.roster.filter((r) => byEnrollment.has(r.enrollment.id)).length,
        0
    );

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-2xl font-bold text-gray-900">Asistencia</h1>
                <p className="text-sm text-gray-500 mt-1">
                    {fromISO(date).toLocaleDateString('es-ES', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                    })}
                    {totalChildren > 0 && ` · ${totalMarked}/${totalChildren} pasados`}
                </p>
            </header>

            <div className="card flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1">
                    <button
                        className="btn-secondary px-2"
                        onClick={() => shiftDay(-1)}
                        aria-label="Día anterior"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <input
                        type="date"
                        className="input w-auto"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                    />
                    <button
                        className="btn-secondary px-2"
                        onClick={() => shiftDay(1)}
                        aria-label="Día siguiente"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>
                <button className="btn-secondary text-sm" onClick={() => setDate(toISO(new Date()))}>
                    Hoy
                </button>
                <select
                    className="input w-auto"
                    value={centerFilter}
                    onChange={(e) => setCenterFilter(e.target.value)}
                >
                    <option value="all">Todos los centros</option>
                    {centers
                        .filter((c) => c.is_active)
                        .map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                </select>
            </div>

            {closure && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
                    <strong>{closure.name}</strong> — este día figura como cerrado, así que no
                    debería haber sesiones. Si pasas lista igualmente, las sesiones no se
                    descontarán del prorrateo de la cuota.
                </div>
            )}

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {loading ? (
                <div className="flex justify-center py-16 text-gray-400">
                    <Loader2 className="w-6 h-6 animate-spin" />
                </div>
            ) : sessions.length === 0 ? (
                <div className="card text-center py-12">
                    <CalendarDays className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500 mb-1">
                        No hay sesiones con niños inscritos este día.
                    </p>
                    <p className="text-sm text-gray-400">
                        Puede que los grupos no tengan horario asignado todavía, o que no toque
                        ninguno {fromISO(date).toLocaleDateString('es-ES', { weekday: 'long' })}.
                    </p>
                    <Link to="/app/centers" className="btn-secondary inline-flex mt-4">
                        Revisar horarios
                    </Link>
                </div>
            ) : (
                <div className="space-y-5">
                    {sessions.map(({ group, activity, center, roster }) => {
                        const meta = ACTIVITY_TYPES[activity!.type];
                        const marked = roster.filter((r) => byEnrollment.has(r.enrollment.id)).length;
                        return (
                            <section key={group.id} className="card">
                                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                                    <div className="flex items-start gap-3 min-w-0">
                                        <span
                                            className="w-1.5 self-stretch rounded-full shrink-0"
                                            style={{ backgroundColor: group.color ?? meta.color }}
                                        />
                                        <div className="min-w-0">
                                            <h2 className="font-semibold text-gray-900">
                                                {group.name}
                                            </h2>
                                            <p className="text-sm text-gray-500">
                                                {center?.name}
                                                {group.time_start &&
                                                    ` · ${formatTimeRange(group.time_start, group.time_end)}`}
                                                {group.room && ` · ${group.room}`}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                        <span className="text-sm text-gray-500 flex items-center gap-1.5">
                                            <Users className="w-3.5 h-3.5" />
                                            {marked}/{roster.length}
                                        </span>
                                        {marked < roster.length && (
                                            <button
                                                className="btn-secondary text-sm"
                                                disabled={saving === group.id}
                                                onClick={() => markAllPresent(group.id, roster)}
                                            >
                                                {saving === group.id ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    'Todos presentes'
                                                )}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <ul className="divide-y divide-gray-100">
                                    {roster.map(({ enrollment, child }) => {
                                        const record = byEnrollment.get(enrollment.id);
                                        return (
                                            <li
                                                key={enrollment.id}
                                                className="flex flex-wrap items-center gap-3 py-2.5"
                                            >
                                                <Link
                                                    to={`/app/children/${child!.id}`}
                                                    className="flex-1 min-w-40 text-gray-900 hover:underline"
                                                >
                                                    {child!.last_name}, {child!.first_name}
                                                </Link>
                                                <div className="flex gap-1.5">
                                                    {STATUSES.map((s) => {
                                                        const active = record?.status === s.value;
                                                        const Icon = s.icon;
                                                        return (
                                                            <button
                                                                key={s.value}
                                                                title={s.label}
                                                                aria-label={s.label}
                                                                disabled={saving === enrollment.id}
                                                                onClick={() =>
                                                                    mark(
                                                                        enrollment.id,
                                                                        group.id,
                                                                        s.value
                                                                    )
                                                                }
                                                                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors disabled:opacity-40 ${
                                                                    active
                                                                        ? `${s.className} text-white`
                                                                        : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                                                                }`}
                                                            >
                                                                <Icon className="w-4 h-4" />
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
