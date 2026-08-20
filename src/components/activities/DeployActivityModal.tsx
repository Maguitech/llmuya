import { useEffect, useMemo, useState } from 'react';
import { X, Building2, Check, AlertTriangle, Loader2, Trash2, Rocket } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import {
    ACTIVITY_TYPES,
    SCHOOL_WEEKDAYS,
    WEEKDAY_SHORT,
    formatWeekdays,
    formatTimeRange,
} from '../../lib/activityTypes';
import type {
    Activity,
    ActivityGroup,
    Center,
    DeployActivityResult,
    WithdrawActivityResult,
    Weekday,
} from '../../types';

type Mode = 'deploy' | 'withdraw';

interface Props {
    activity: Activity;
    mode: Mode;
    onClose: () => void;
}

/**
 * Alta o baja de una actividad en varios centros a la vez.
 *
 * Ambas operaciones se resuelven en el servidor con una sola llamada RPC
 * (`deploy_activity_to_centers` / `withdraw_activity_from_centers`), que son
 * idempotentes y validan permisos. La retirada nunca borra grupos con
 * inscripciones activas salvo que se fuerce explícitamente.
 */
export function DeployActivityModal({ activity, mode, onClose }: Props) {
    const centers = useDataStore((s) => s.centers);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);
    const getGroupsByActivity = useDataStore((s) => s.getGroupsByActivity);
    const addActivityGroups = useDataStore((s) => s.addActivityGroups);
    const deleteActivityGroups = useDataStore((s) => s.deleteActivityGroups);
    const updateActivityGroup = useDataStore((s) => s.updateActivityGroup);

    const course = getCurrentCourse();
    const existingGroups = getGroupsByActivity(activity.id);
    const meta = ACTIVITY_TYPES[activity.type];

    /** Centros donde la actividad ya está desplegada este curso. */
    const deployedCenterIds = useMemo(
        () => new Set(existingGroups.map((g) => g.center_id)),
        [existingGroups]
    );

    /** En alta se ofrecen los centros que aún no la tienen; en baja, los que sí. */
    const eligibleCenters = useMemo(
        () =>
            centers
                .filter((c) => c.is_active)
                .filter((c) =>
                    mode === 'deploy' ? !deployedCenterIds.has(c.id) : deployedCenterIds.has(c.id)
                )
                .sort((a, b) => a.name.localeCompare(b.name, 'es')),
        [centers, deployedCenterIds, mode]
    );

    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [weekdays, setWeekdays] = useState<Weekday[]>(SCHOOL_WEEKDAYS.slice(0, 2));
    const [timeStart, setTimeStart] = useState('17:00');
    const [timeEnd, setTimeEnd] = useState('18:00');
    const [maxCapacity, setMaxCapacity] = useState<number>(activity.max_participants ?? 20);
    const [priceMonth, setPriceMonth] = useState<number>(activity.default_price_month ?? 0);
    const [nameSuffix, setNameSuffix] = useState('');
    const [publish, setPublish] = useState(true);
    const [force, setForce] = useState(false);

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<
        { deployed?: DeployActivityResult[]; withdrawn?: WithdrawActivityResult[] } | null
    >(null);

    // Por defecto se preseleccionan todos los centros elegibles: el caso de uso
    // dominante es "esta actividad va en todos los centros".
    useEffect(() => {
        setSelected(new Set(eligibleCenters.map((c) => c.id)));
    }, [eligibleCenters]);

    const allSelected = selected.size > 0 && selected.size === eligibleCenters.length;

    function toggleCenter(id: string) {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    function toggleAll() {
        setSelected(allSelected ? new Set() : new Set(eligibleCenters.map((c) => c.id)));
    }

    function toggleWeekday(day: Weekday) {
        setWeekdays((prev) =>
            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
        );
    }

    async function handleDeploy() {
        if (!course) {
            setError('No hay un curso activo seleccionado.');
            return;
        }
        if (selected.size === 0) {
            setError('Selecciona al menos un centro.');
            return;
        }
        if (weekdays.length === 0) {
            setError('Selecciona al menos un día de la semana.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const { data, error: rpcError } = await supabase.rpc('deploy_activity_to_centers', {
                p_activity_id: activity.id,
                p_course_id: course.id,
                p_center_ids: [...selected],
                p_weekdays: weekdays,
                p_time_start: timeStart || null,
                p_time_end: timeEnd || null,
                p_max_capacity: maxCapacity || null,
                p_price_month: priceMonth,
                p_name_suffix: nameSuffix.trim() || null,
            });
            if (rpcError) throw rpcError;

            const rows = (data ?? []) as DeployActivityResult[];
            const createdIds = rows.filter((r) => r.created).map((r) => r.activity_group_id);

            // La función crea los grupos sin publicar; si se ha pedido, se
            // publican aquí. Sin esto quedaban invisibles en la web sin que
            // nada lo indicara.
            if (publish && createdIds.length > 0) {
                const { error: pubError } = await supabase
                    .from('activity_groups')
                    .update({ is_published: true })
                    .in('id', createdIds);
                if (pubError) throw pubError;
            }

            // Traemos los grupos recién creados para que el store quede
            // completo sin recargar toda la página.
            if (createdIds.length > 0) {
                const { data: groups, error: fetchError } = await supabase
                    .from('activity_groups')
                    .select('*')
                    .in('id', createdIds);
                if (fetchError) throw fetchError;
                addActivityGroups((groups ?? []) as ActivityGroup[]);
            }

            setResult({ deployed: rows });
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al desplegar la actividad');
        } finally {
            setSaving(false);
        }
    }

    async function handleWithdraw() {
        if (!course) {
            setError('No hay un curso activo seleccionado.');
            return;
        }
        if (selected.size === 0) {
            setError('Selecciona al menos un centro.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const { data, error: rpcError } = await supabase.rpc('withdraw_activity_from_centers', {
                p_activity_id: activity.id,
                p_course_id: course.id,
                p_center_ids: [...selected],
                p_force: force,
            });
            if (rpcError) throw rpcError;

            const rows = (data ?? []) as WithdrawActivityResult[];
            deleteActivityGroups(rows.filter((r) => r.action === 'deleted').map((r) => r.activity_group_id));
            rows
                .filter((r) => r.action === 'cancelled')
                .forEach((r) => updateActivityGroup(r.activity_group_id, { status: 'cancelled' }));

            setResult({ withdrawn: rows });
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al retirar la actividad');
        } finally {
            setSaving(false);
        }
    }

    // ── Pantalla de resultado ────────────────────────────────────────────────
    if (result) {
        const skipped = result.withdrawn?.filter((r) => r.action === 'skipped') ?? [];
        return (
            <Shell title="Resultado" onClose={onClose}>
                <div className="space-y-4">
                    {result.deployed && (
                        <Summary
                            ok={result.deployed.filter((r) => r.created).length}
                            okLabel="centros con la actividad dada de alta"
                            neutral={result.deployed.filter((r) => !r.created).length}
                            neutralLabel="ya la tenían (sin cambios)"
                        />
                    )}
                    {result.withdrawn && (
                        <Summary
                            ok={result.withdrawn.filter((r) => r.action === 'deleted').length}
                            okLabel="grupos eliminados"
                            neutral={result.withdrawn.filter((r) => r.action === 'cancelled').length}
                            neutralLabel="grupos cancelados (tenían inscripciones)"
                        />
                    )}

                    {skipped.length > 0 && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 p-4">
                            <div className="flex gap-2 text-amber-800 font-medium mb-2">
                                <AlertTriangle className="w-5 h-5 shrink-0" />
                                {skipped.length} centro{skipped.length > 1 ? 's' : ''} sin cambios
                            </div>
                            <p className="text-sm text-amber-700 mb-2">
                                Tienen inscripciones activas. Marca «Forzar» para cancelarlos igualmente.
                            </p>
                            <ul className="text-sm text-amber-700 space-y-1">
                                {skipped.map((r) => (
                                    <li key={r.activity_group_id}>
                                        {centers.find((c) => c.id === r.center_id)?.name ?? r.center_id} —{' '}
                                        {r.active_enrollments} inscripcion
                                        {r.active_enrollments === 1 ? '' : 'es'}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <button className="btn-primary w-full" onClick={onClose}>
                        Cerrar
                    </button>
                </div>
            </Shell>
        );
    }

    // ── Formulario ───────────────────────────────────────────────────────────
    const isDeploy = mode === 'deploy';

    return (
        <Shell
            title={isDeploy ? 'Dar de alta en centros' : 'Retirar de centros'}
            subtitle={
                <span className="flex items-center gap-2">
                    <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: activity.color ?? meta.color }}
                    />
                    {activity.name}
                    <span className="text-gray-400">·</span>
                    <span className="text-gray-500">{meta.label}</span>
                    {course && (
                        <>
                            <span className="text-gray-400">·</span>
                            <span className="text-gray-500">{course.name}</span>
                        </>
                    )}
                </span>
            }
            onClose={onClose}
        >
            {!course && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800 mb-4">
                    No hay ningún curso marcado como activo. Configúralo en Cursos antes de continuar.
                </div>
            )}

            {eligibleCenters.length === 0 ? (
                <div className="text-center py-10 text-gray-500">
                    <Building2 className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    {isDeploy
                        ? 'Todos los centros activos ya ofrecen esta actividad.'
                        : 'Esta actividad no está dada de alta en ningún centro.'}
                </div>
            ) : (
                <div className="space-y-5">
                    {/* Selección de centros */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label className="label mb-0">
                                Centros ({selected.size}/{eligibleCenters.length})
                            </label>
                            <button
                                type="button"
                                onClick={toggleAll}
                                className="text-sm font-medium"
                                style={{ color: 'var(--llumya-teal)' }}
                            >
                                {allSelected ? 'Ninguno' : 'Todos'}
                            </button>
                        </div>
                        <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-200 divide-y">
                            {eligibleCenters.map((center) => (
                                <CenterRow
                                    key={center.id}
                                    center={center}
                                    checked={selected.has(center.id)}
                                    onToggle={() => toggleCenter(center.id)}
                                    group={
                                        isDeploy
                                            ? undefined
                                            : existingGroups.find((g) => g.center_id === center.id)
                                    }
                                />
                            ))}
                        </div>
                    </div>

                    {isDeploy ? (
                        <>
                            {/* Horario común */}
                            <div>
                                <label className="label">Días de la semana</label>
                                <div className="flex gap-2">
                                    {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((day) => (
                                        <button
                                            key={day}
                                            type="button"
                                            onClick={() => toggleWeekday(day)}
                                            className={`w-10 h-10 rounded-lg text-sm font-semibold border transition-colors ${
                                                weekdays.includes(day)
                                                    ? 'text-white border-transparent'
                                                    : 'bg-white text-gray-500 border-gray-300 hover:border-gray-400'
                                            }`}
                                            style={
                                                weekdays.includes(day)
                                                    ? { backgroundColor: 'var(--llumya-navy)' }
                                                    : undefined
                                            }
                                        >
                                            {WEEKDAY_SHORT[day]}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* En móvil una columna: cuatro campos a dos columnas
                                dejan ~120px cada uno y los selectores de hora
                                se vuelven inservibles. */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="label">Hora de inicio</label>
                                    <input
                                        type="time"
                                        className="input"
                                        value={timeStart}
                                        onChange={(e) => setTimeStart(e.target.value)}
                                    />
                                </div>
                                <div>
                                    <label className="label">Hora de fin</label>
                                    <input
                                        type="time"
                                        className="input"
                                        value={timeEnd}
                                        onChange={(e) => setTimeEnd(e.target.value)}
                                    />
                                </div>
                                <div>
                                    <label className="label">Aforo por grupo</label>
                                    <input
                                        type="number"
                                        min={1}
                                        className="input"
                                        value={maxCapacity}
                                        onChange={(e) => setMaxCapacity(Number(e.target.value))}
                                    />
                                </div>
                                <div>
                                    <label className="label">Cuota mensual (€)</label>
                                    <input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        className="input"
                                        value={priceMonth}
                                        onChange={(e) => setPriceMonth(Number(e.target.value))}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="label">Nombre del grupo (opcional)</label>
                                <input
                                    type="text"
                                    className="input"
                                    placeholder={activity.name}
                                    value={nameSuffix}
                                    onChange={(e) => setNameSuffix(e.target.value)}
                                />
                                <p className="text-xs text-gray-500 mt-1">
                                    Se aplica igual en todos los centros. Útil para distinguir turnos
                                    («{activity.name} — tarde»). Si se deja vacío se usa el nombre de la
                                    actividad.
                                </p>
                            </div>

                            <label className="flex items-start gap-3 cursor-pointer">
                                <input
                                    type="checkbox"
                                    className="mt-0.5"
                                    checked={publish}
                                    onChange={(e) => setPublish(e.target.checked)}
                                />
                                <span className="text-sm text-gray-700">
                                    <strong>Publicar en la web.</strong> Si lo desmarcas, los grupos
                                    se crean ocultos y no aparecerán en la web pública ni en el
                                    formulario de inscripción hasta que los publiques desde la ficha
                                    del centro.
                                </span>
                            </label>

                            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm text-slate-600">
                                Se creará un grupo por centro con horario{' '}
                                <strong>{formatWeekdays(weekdays)}</strong>{' '}
                                <strong>{formatTimeRange(timeStart, timeEnd)}</strong>. Después puedes
                                ajustar cada grupo por separado (horario, monitor, aforo o precio) desde la
                                ficha del centro.
                            </div>
                        </>
                    ) : (
                        <label className="flex items-start gap-3 rounded-lg bg-red-50 border border-red-200 p-3 cursor-pointer">
                            <input
                                type="checkbox"
                                className="mt-0.5"
                                checked={force}
                                onChange={(e) => setForce(e.target.checked)}
                            />
                            <span className="text-sm text-red-800">
                                <strong>Forzar la retirada.</strong> Los grupos sin inscripciones se
                                eliminan siempre. Marca esta casilla para cancelar también los que tengan
                                niños inscritos; sus inscripciones dejarán de facturarse.
                            </span>
                        </label>
                    )}

                    {error && (
                        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                            {error}
                        </div>
                    )}

                    <div className="flex gap-3 pt-1">
                        <button type="button" className="btn-secondary flex-1" onClick={onClose}>
                            Cancelar
                        </button>
                        <button
                            type="button"
                            className={isDeploy ? 'btn-primary flex-1' : 'btn-danger flex-1'}
                            disabled={saving || selected.size === 0 || !course}
                            onClick={isDeploy ? handleDeploy : handleWithdraw}
                        >
                            {saving ? (
                                <span className="flex items-center justify-center gap-2">
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Procesando…
                                </span>
                            ) : (
                                <span className="flex items-center justify-center gap-2">
                                    {isDeploy ? (
                                        <Rocket className="w-4 h-4" />
                                    ) : (
                                        <Trash2 className="w-4 h-4" />
                                    )}
                                    {isDeploy
                                        ? `Dar de alta en ${selected.size} centro${selected.size === 1 ? '' : 's'}`
                                        : `Retirar de ${selected.size} centro${selected.size === 1 ? '' : 's'}`}
                                </span>
                            )}
                        </button>
                    </div>
                </div>
            )}
        </Shell>
    );
}

// ─── Piezas de presentación ──────────────────────────────────────────────────

function Shell({
    title,
    subtitle,
    onClose,
    children,
}: {
    title: string;
    subtitle?: React.ReactNode;
    onClose: () => void;
    children: React.ReactNode;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto animate-slideIn">
                <div className="flex items-start justify-between p-4 sm:p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
                    <div>
                        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
                        {subtitle && <div className="text-sm mt-1">{subtitle}</div>}
                    </div>
                    <button
                        onClick={onClose}
                        className="text-gray-400 hover:text-gray-600 p-1"
                        aria-label="Cerrar"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <div className="p-4 sm:p-6">{children}</div>
            </div>
        </div>
    );
}

function CenterRow({
    center,
    checked,
    onToggle,
    group,
}: {
    center: Center;
    checked: boolean;
    onToggle: () => void;
    group?: ActivityGroup;
}) {
    return (
        <label className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer">
            <input type="checkbox" checked={checked} onChange={onToggle} />
            <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
            <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-gray-900 truncate">{center.name}</span>
                {center.city && <span className="block text-xs text-gray-500">{center.city}</span>}
            </span>
            {group && (
                <span className="text-xs text-right text-gray-500 shrink-0">
                    <span className="block">{formatWeekdays(group.weekdays)}</span>
                    <span className="block">{formatTimeRange(group.time_start, group.time_end)}</span>
                    {group.current_enrollment > 0 && (
                        <span className="block font-medium text-gray-700">
                            {group.current_enrollment} inscritos
                        </span>
                    )}
                </span>
            )}
        </label>
    );
}

function Summary({
    ok,
    okLabel,
    neutral,
    neutralLabel,
}: {
    ok: number;
    okLabel: string;
    neutral: number;
    neutralLabel: string;
}) {
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2 text-green-700">
                <Check className="w-5 h-5" />
                <span>
                    <strong>{ok}</strong> {okLabel}
                </span>
            </div>
            {neutral > 0 && (
                <div className="text-sm text-gray-500 pl-7">
                    <strong>{neutral}</strong> {neutralLabel}
                </div>
            )}
        </div>
    );
}
