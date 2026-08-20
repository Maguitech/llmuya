import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Loader2, AlertTriangle, Check, Copy } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { ACTIVITY_TYPES, WEEKDAY_SHORT } from '../../lib/activityTypes';
import type { ActivityGroup, Weekday } from '../../types';

/** Lo que se puede editar de cada grupo en esta pantalla. */
interface Row {
    weekdays: Weekday[];
    time_start: string;
    time_end: string;
    price_month: string;
}

const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * Horarios y cuotas de todos los grupos del curso, en una sola rejilla.
 *
 * Existe porque montar el curso significa rellenar lo mismo en catorce grupos,
 * y hacerlo entrando en la ficha de cada uno es media hora de clics. Aquí se
 * edita todo y se guarda de una vez, mandando solo lo que ha cambiado.
 */
export function SchedulesPage() {
    const activityGroups = useDataStore((s) => s.activityGroups);
    const activities = useDataStore((s) => s.activities);
    const centers = useDataStore((s) => s.centers);
    const updateActivityGroup = useDataStore((s) => s.updateActivityGroup);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const course = getCurrentCourse();

    const [rows, setRows] = useState<Record<string, Row>>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(0);

    /** Grupos del curso, agrupados por centro. */
    const byCenter = useMemo(() => {
        if (!course) return [];
        const map = new Map<string, ActivityGroup[]>();
        for (const g of activityGroups) {
            if (g.course_id !== course.id || g.status === 'cancelled') continue;
            map.set(g.center_id, [...(map.get(g.center_id) ?? []), g]);
        }
        return [...map.entries()]
            .map(([centerId, groups]) => ({
                center: centers.find((c) => c.id === centerId),
                groups: groups.sort((a, b) => a.name.localeCompare(b.name, 'es')),
            }))
            .filter((e) => e.center)
            .sort((a, b) => a.center!.name.localeCompare(b.center!.name, 'es'));
    }, [course, activityGroups, centers]);

    /** Estado inicial a partir de lo que hay en la base de datos. */
    useEffect(() => {
        const next: Record<string, Row> = {};
        for (const { groups } of byCenter) {
            for (const g of groups) {
                next[g.id] = {
                    weekdays: g.weekdays ?? [],
                    time_start: g.time_start ? g.time_start.slice(0, 5) : '',
                    time_end: g.time_end ? g.time_end.slice(0, 5) : '',
                    price_month: g.price_month != null ? String(g.price_month) : '',
                };
            }
        }
        setRows(next);
    }, [byCenter]);

    function patch(id: string, change: Partial<Row>) {
        setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...change } }));
        setSaved(0);
    }

    function toggleDay(id: string, day: Weekday) {
        const current = rows[id]?.weekdays ?? [];
        patch(id, {
            weekdays: current.includes(day)
                ? current.filter((d) => d !== day)
                : [...current, day].sort((a, b) => a - b),
        });
    }

    /** Copia horario y cuota del grupo anterior: la mayoría se repiten. */
    function copyFrom(fromId: string, toId: string) {
        const src = rows[fromId];
        if (!src) return;
        patch(toId, { ...src });
    }

    /** Solo se envía lo que difiere de la base de datos. */
    const changed = useMemo(() => {
        const ids: string[] = [];
        for (const { groups } of byCenter) {
            for (const g of groups) {
                const r = rows[g.id];
                if (!r) continue;
                const dbDays = (g.weekdays ?? []).join(',');
                const dbStart = g.time_start ? g.time_start.slice(0, 5) : '';
                const dbEnd = g.time_end ? g.time_end.slice(0, 5) : '';
                const dbPrice = g.price_month != null ? String(g.price_month) : '';
                if (
                    r.weekdays.join(',') !== dbDays ||
                    r.time_start !== dbStart ||
                    r.time_end !== dbEnd ||
                    r.price_month !== dbPrice
                ) {
                    ids.push(g.id);
                }
            }
        }
        return ids;
    }, [rows, byCenter]);

    async function handleSave() {
        if (changed.length === 0) return;
        setSaving(true);
        setError(null);
        try {
            for (const id of changed) {
                const r = rows[id];
                const payload = {
                    weekdays: r.weekdays,
                    // Postgres rechaza '' en columnas time y numeric.
                    time_start: r.time_start || null,
                    time_end: r.time_end || null,
                    price_month: r.price_month === '' ? null : Number(r.price_month),
                };
                const { error: dbError } = await supabase
                    .from('activity_groups')
                    .update(payload)
                    .eq('id', id);
                if (dbError) throw dbError;
                updateActivityGroup(id, payload as Partial<ActivityGroup>);
            }
            setSaved(changed.length);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al guardar');
        } finally {
            setSaving(false);
        }
    }

    const total = byCenter.reduce((n, c) => n + c.groups.length, 0);
    const incomplete = byCenter.reduce(
        (n, c) =>
            n +
            c.groups.filter((g) => {
                const r = rows[g.id];
                return !r || r.weekdays.length === 0 || !r.time_start || r.price_month === '';
            }).length,
        0
    );

    if (!course) {
        return (
            <div className="card text-center py-12">
                <p className="text-gray-500">No hay curso activo.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Horarios y cuotas</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        {course.name} · {total} grupo{total === 1 ? '' : 's'}
                        {incomplete > 0 && ` · ${incomplete} sin completar`}
                    </p>
                </div>
                <button
                    className="btn-primary flex items-center gap-2"
                    disabled={saving || changed.length === 0}
                    onClick={handleSave}
                >
                    {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                        <Save className="w-4 h-4" />
                    )}
                    {changed.length > 0 ? `Guardar ${changed.length} cambio(s)` : 'Sin cambios'}
                </button>
            </header>

            {incomplete > 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800 flex gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                        <strong>{incomplete}</strong> grupo(s) sin días, hora o cuota. Sin días no
                        aparecen al pasar lista; sin cuota, la facturación genera cargos de 0 €.
                    </span>
                </div>
            )}

            {saved > 0 && (
                <div className="rounded-lg bg-teal-50 border border-teal-200 p-3 text-sm text-teal-800 flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    {saved} grupo(s) guardado(s).
                </div>
            )}

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {byCenter.length === 0 ? (
                <div className="card text-center py-12">
                    <p className="text-gray-500">Este curso no tiene grupos todavía.</p>
                    <Link to="/app/activities" className="btn-primary inline-flex mt-4">
                        Ir al catálogo
                    </Link>
                </div>
            ) : (
                byCenter.map(({ center, groups }) => (
                    <section key={center!.id}>
                        <h2 className="font-semibold text-gray-900 mb-3">
                            {center!.name}
                            <span className="ml-2 text-sm font-normal text-gray-400">
                                {groups.length} grupo{groups.length === 1 ? '' : 's'}
                            </span>
                        </h2>

                        <div className="space-y-3">
                            {groups.map((g, i) => {
                                const r = rows[g.id];
                                if (!r) return null;
                                const activity = activities.find((a) => a.id === g.activity_id);
                                const meta = activity
                                    ? ACTIVITY_TYPES[activity.type]
                                    : ACTIVITY_TYPES.extraescolar;
                                const done =
                                    r.weekdays.length > 0 && r.time_start && r.price_month !== '';

                                return (
                                    <article
                                        key={g.id}
                                        className={`card ${done ? '' : 'border-amber-300'}`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <span
                                                className="w-1.5 self-stretch rounded-full shrink-0"
                                                style={{ backgroundColor: g.color ?? meta.color }}
                                            />
                                            <div className="flex-1 min-w-0 space-y-3">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <h3 className="font-medium text-gray-900">
                                                        {g.name}
                                                        {g.grades && (
                                                            <span className="ml-2 text-sm font-normal text-gray-400">
                                                                {g.grades}
                                                            </span>
                                                        )}
                                                    </h3>
                                                    {i > 0 && (
                                                        <button
                                                            type="button"
                                                            className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1"
                                                            title="Copiar horario y cuota del grupo anterior"
                                                            onClick={() =>
                                                                copyFrom(groups[i - 1].id, g.id)
                                                            }
                                                        >
                                                            <Copy className="w-3 h-3" />
                                                            Copiar del anterior
                                                        </button>
                                                    )}
                                                </div>

                                                {/* Días */}
                                                <div className="flex flex-wrap gap-1.5">
                                                    {DAYS.map((d) => {
                                                        const on = r.weekdays.includes(d);
                                                        return (
                                                            <button
                                                                key={d}
                                                                type="button"
                                                                onClick={() => toggleDay(g.id, d)}
                                                                className={`w-9 h-9 rounded-lg text-sm font-semibold border transition-colors ${
                                                                    on
                                                                        ? 'text-white border-transparent'
                                                                        : 'bg-white text-gray-400 border-gray-300 hover:border-gray-400'
                                                                }`}
                                                                style={
                                                                    on
                                                                        ? {
                                                                              backgroundColor:
                                                                                  'var(--llumya-navy)',
                                                                          }
                                                                        : undefined
                                                                }
                                                            >
                                                                {WEEKDAY_SHORT[d]}
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                {/* Horas y cuota */}
                                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                    <label className="block">
                                                        <span className="text-xs text-gray-500">
                                                            Inicio
                                                        </span>
                                                        <input
                                                            type="time"
                                                            className="input"
                                                            value={r.time_start}
                                                            onChange={(e) =>
                                                                patch(g.id, {
                                                                    time_start: e.target.value,
                                                                })
                                                            }
                                                        />
                                                    </label>
                                                    <label className="block">
                                                        <span className="text-xs text-gray-500">
                                                            Fin
                                                        </span>
                                                        <input
                                                            type="time"
                                                            className="input"
                                                            value={r.time_end}
                                                            onChange={(e) =>
                                                                patch(g.id, {
                                                                    time_end: e.target.value,
                                                                })
                                                            }
                                                        />
                                                    </label>
                                                    <label className="block">
                                                        <span className="text-xs text-gray-500">
                                                            Cuota mensual (€)
                                                        </span>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            step="0.01"
                                                            className="input"
                                                            value={r.price_month}
                                                            onChange={(e) =>
                                                                patch(g.id, {
                                                                    price_month: e.target.value,
                                                                })
                                                            }
                                                        />
                                                    </label>
                                                </div>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                ))
            )}
        </div>
    );
}
