import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Euro,
    FileText,
    Loader2,
    RefreshCw,
    Lock,
    AlertTriangle,
    Receipt,
    CheckCircle2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import type {
    EnrollmentCharge,
    Invoice,
    GenerateChargesResult,
    GenerateInvoicesResult,
} from '../../types';

const eur = (n: number) =>
    new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n ?? 0);

/**
 * Facturación mensual.
 *
 * Los dos pasos son deliberadamente distintos y en este orden:
 *
 *  1. Generar cuotas — calcula el cargo de cada inscripción del periodo,
 *     prorrateando altas y bajas según las sesiones reales del grupo. Se puede
 *     repetir tantas veces como haga falta: recalcula y no toca lo ya facturado.
 *  2. Emitir facturas — agrupa los cargos por familia, consume la numeración y
 *     los bloquea. Esto ya no se deshace desde aquí.
 */
export function BillingPage() {
    const billingPeriods = useDataStore((s) => s.billingPeriods);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);
    const getPeriodsByCourse = useDataStore((s) => s.getPeriodsByCourse);
    const families = useDataStore((s) => s.families);
    const children = useDataStore((s) => s.children);
    const enrollments = useDataStore((s) => s.enrollments);

    const course = getCurrentCourse();
    const periods = useMemo(
        () => (course ? getPeriodsByCourse(course.id) : billingPeriods),
        [course, getPeriodsByCourse, billingPeriods]
    );

    const [periodId, setPeriodId] = useState<string>('');
    const [charges, setCharges] = useState<EnrollmentCharge[]>([]);
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [loading, setLoading] = useState(false);
    const [working, setWorking] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    /** Por defecto, el periodo en el que estamos hoy. */
    useEffect(() => {
        if (periodId || periods.length === 0) return;
        const today = new Date().toISOString().slice(0, 10);
        const current =
            periods.find((p) => p.start_date <= today && p.end_date >= today) ?? periods[0];
        setPeriodId(current.id);
    }, [periods, periodId]);

    const period = periods.find((p) => p.id === periodId);

    const load = useCallback(async () => {
        if (!periodId) return;
        setLoading(true);
        setError(null);
        const [c, i] = await Promise.all([
            supabase.from('enrollment_charges').select('*').eq('billing_period_id', periodId),
            supabase.from('invoices').select('*').eq('billing_period_id', periodId),
        ]);
        if (c.error) setError(c.error.message);
        setCharges((c.data ?? []) as EnrollmentCharge[]);
        setInvoices((i.data ?? []) as Invoice[]);
        setLoading(false);
    }, [periodId]);

    useEffect(() => {
        void load();
    }, [load]);

    async function generateCharges() {
        if (!periodId) return;
        setWorking('charges');
        setError(null);
        setNotice(null);
        try {
            const { data, error: rpcError } = await supabase.rpc('generate_period_charges', {
                p_billing_period_id: periodId,
            });
            if (rpcError) throw rpcError;
            const r = (data ?? [])[0] as GenerateChargesResult | undefined;
            if (r) {
                setNotice(
                    `${r.charges_created} cuotas nuevas y ${r.charges_updated} recalculadas. ` +
                        `Total del periodo: ${eur(r.total_amount)}.`
                );
            }
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al generar las cuotas');
        } finally {
            setWorking(null);
        }
    }

    async function generateInvoices() {
        if (!periodId || !period) return;
        const pending = charges.filter((c) => !c.invoice_id && c.status === 'pending');
        if (pending.length === 0) return;
        if (
            !confirm(
                `Se emitirán facturas para ${pending.length} cargo(s) de ${period.name}.\n\n` +
                    'Los cargos quedarán bloqueados y consumirán numeración. Esto no se puede deshacer desde aquí.\n\n¿Continuar?'
            )
        )
            return;

        setWorking('invoices');
        setError(null);
        setNotice(null);
        try {
            const { data, error: rpcError } = await supabase.rpc('generate_period_invoices', {
                p_billing_period_id: periodId,
            });
            if (rpcError) throw rpcError;
            const r = (data ?? [])[0] as GenerateInvoicesResult | undefined;
            if (r) {
                setNotice(
                    `${r.invoices_created} factura(s) emitidas por ${eur(r.total_amount)}.`
                );
            }
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al emitir las facturas');
        } finally {
            setWorking(null);
        }
    }

    // ─── Totales ────────────────────────────────────────────────────────────
    const pendingCharges = charges.filter((c) => !c.invoice_id && c.status === 'pending');
    const totalCharges = charges.reduce((s, c) => s + Number(c.amount ?? 0), 0);
    const totalPending = pendingCharges.reduce((s, c) => s + Number(c.amount ?? 0), 0);
    const totalInvoiced = invoices.reduce((s, i) => s + Number(i.total ?? 0), 0);
    /** Prorrateados: los que no cubren el mes entero. */
    const prorated = charges.filter((c) => Number(c.prorate_factor ?? 1) < 0.999);
    const noIban = families.filter((f) => !f.iban).length;

    /** Nombre del niño de cada cargo, para el listado. */
    const childOf = useMemo(() => {
        const map = new Map<string, string>();
        for (const c of charges) {
            const e = enrollments.find((x) => x.id === c.enrollment_id);
            const ch = e && children.find((x) => x.id === e.child_id);
            if (ch) map.set(c.id, `${ch.first_name} ${ch.last_name}`);
        }
        return map;
    }, [charges, enrollments, children]);

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Facturación</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        {course?.name ?? 'Sin curso activo'}
                    </p>
                </div>
                <button
                    className="btn-secondary flex items-center gap-2"
                    onClick={() => void load()}
                    disabled={loading}
                >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar
                </button>
            </header>

            {periods.length === 0 ? (
                <div className="card text-center py-12">
                    <p className="text-gray-500">
                        Este curso no tiene periodos de facturación configurados.
                    </p>
                </div>
            ) : (
                <>
                    <div className="card flex flex-wrap items-end gap-4">
                        <div className="w-full sm:w-auto sm:min-w-52">
                            <label className="label">Periodo</label>
                            <select
                                className="input"
                                value={periodId}
                                onChange={(e) => setPeriodId(e.target.value)}
                            >
                                {periods.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                        {p.is_closed ? ' (cerrado)' : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {period && (
                            <p className="text-sm text-gray-500 pb-2">
                                Del {period.start_date} al {period.end_date}
                                {period.due_date && ` · cargo el ${period.due_date}`}
                            </p>
                        )}
                    </div>

                    {/* Resumen */}
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <Stat icon={Euro} value={eur(totalCharges)} label="Cuotas del periodo" />
                        <Stat
                            icon={FileText}
                            value={String(charges.length)}
                            label={`${prorated.length} prorrateadas`}
                        />
                        <Stat icon={Receipt} value={eur(totalInvoiced)} label={`${invoices.length} facturas`} />
                        <Stat
                            icon={CheckCircle2}
                            value={eur(totalPending)}
                            label={`${pendingCharges.length} sin facturar`}
                        />
                    </div>

                    {/* Acciones */}
                    <div className="card space-y-4">
                        <div className="flex flex-wrap gap-3">
                            <button
                                className="btn-primary flex items-center gap-2"
                                disabled={working !== null || period?.is_closed}
                                onClick={generateCharges}
                            >
                                {working === 'charges' ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <Euro className="w-4 h-4" />
                                )}
                                1. Generar cuotas
                            </button>
                            <button
                                className="btn-accent flex items-center gap-2"
                                disabled={
                                    working !== null ||
                                    pendingCharges.length === 0 ||
                                    period?.is_closed
                                }
                                onClick={generateInvoices}
                            >
                                {working === 'invoices' ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <Receipt className="w-4 h-4" />
                                )}
                                2. Emitir facturas
                            </button>
                        </div>
                        <p className="text-sm text-gray-500">
                            Generar cuotas se puede repetir: recalcula el prorrateo y no toca lo ya
                            facturado. Emitir facturas consume numeración y bloquea los cargos.
                        </p>
                    </div>

                    {notice && (
                        <div className="rounded-lg bg-teal-50 border border-teal-200 p-3 text-sm text-teal-800">
                            {notice}
                        </div>
                    )}
                    {error && (
                        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                            {error}
                        </div>
                    )}
                    {noIban > 0 && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800 flex gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                                <strong>{noIban}</strong> familia(s) sin IBAN. Sus facturas se
                                emitirán igualmente, pero no podrán incluirse en la remesa de
                                domiciliaciones.
                            </span>
                        </div>
                    )}

                    {/* Cargos */}
                    {loading ? (
                        <div className="flex justify-center py-12 text-gray-400">
                            <Loader2 className="w-6 h-6 animate-spin" />
                        </div>
                    ) : charges.length === 0 ? (
                        <div className="card text-center py-10">
                            <p className="text-gray-500">
                                Este periodo no tiene cuotas generadas todavía.
                            </p>
                            <p className="text-sm text-gray-400 mt-1">
                                Pulsa «Generar cuotas» para calcularlas a partir de las
                                inscripciones activas.
                            </p>
                        </div>
                    ) : (
                        <div className="card p-0 overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-gray-50 border-b border-gray-200">
                                        <tr className="text-left text-gray-500">
                                            <th className="px-4 py-3 font-medium">Concepto</th>
                                            <th className="px-4 py-3 font-medium">Niño</th>
                                            <th className="px-4 py-3 font-medium text-right">Base</th>
                                            <th className="px-4 py-3 font-medium text-right">Prorrateo</th>
                                            <th className="px-4 py-3 font-medium text-right">Importe</th>
                                            <th className="px-4 py-3 font-medium">Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {charges.map((c) => {
                                            const factor = Number(c.prorate_factor ?? 1);
                                            return (
                                                <tr key={c.id} className="hover:bg-gray-50">
                                                    <td className="px-4 py-2.5 text-gray-900">
                                                        {c.concept}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-gray-600">
                                                        {childOf.get(c.id) ?? '—'}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right text-gray-600">
                                                        {eur(Number(c.base_amount))}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right">
                                                        {factor < 0.999 ? (
                                                            <span
                                                                className="chip bg-amber-50 text-amber-700"
                                                                title={`${c.sessions_expected} sesiones`}
                                                            >
                                                                {Math.round(factor * 100)}%
                                                            </span>
                                                        ) : (
                                                            <span className="text-gray-400">—</span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-medium text-gray-900">
                                                        {eur(Number(c.amount))}
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        {c.is_locked ? (
                                                            <span className="chip bg-gray-100 text-gray-600 gap-1">
                                                                <Lock className="w-3 h-3" />
                                                                Facturado
                                                            </span>
                                                        ) : (
                                                            <span className="chip bg-teal-50 text-teal-700">
                                                                Pendiente
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Facturas */}
                    {invoices.length > 0 && (
                        <section>
                            <h2 className="font-semibold text-gray-900 mb-3">
                                Facturas emitidas ({invoices.length})
                            </h2>
                            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                                {invoices.map((inv) => {
                                    const family = families.find((f) => f.id === inv.family_id);
                                    return (
                                        <article key={inv.id} className="card">
                                            <div className="flex items-start justify-between gap-2">
                                                <span className="font-mono text-sm font-medium text-gray-900">
                                                    {inv.invoice_number}
                                                </span>
                                                <span
                                                    className={`chip ${
                                                        inv.status === 'paid'
                                                            ? 'bg-teal-50 text-teal-700'
                                                            : 'bg-amber-50 text-amber-700'
                                                    }`}
                                                >
                                                    {inv.status === 'paid' ? 'Cobrada' : 'Pendiente'}
                                                </span>
                                            </div>
                                            <p className="text-sm text-gray-600 mt-2">
                                                {family?.primary_contact_name ?? 'Familia'}
                                            </p>
                                            {family && !family.iban && (
                                                <p className="chip bg-amber-50 text-amber-700 mt-2">
                                                    Sin domiciliación
                                                </p>
                                            )}
                                            <p className="text-lg font-semibold text-gray-900 mt-3">
                                                {eur(Number(inv.total))}
                                            </p>
                                            <p className="text-xs text-gray-500">
                                                Emitida {inv.issue_date}
                                                {inv.due_date && ` · vence ${inv.due_date}`}
                                            </p>
                                        </article>
                                    );
                                })}
                            </div>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}

function Stat({
    icon: Icon,
    value,
    label,
}: {
    icon: typeof Euro;
    value: string;
    label: string;
}) {
    return (
        <div className="card">
            <Icon className="w-5 h-5 text-gray-400 mb-2" />
            <p className="text-xl font-bold text-gray-900">{value}</p>
            <p className="text-sm text-gray-500 mt-0.5">{label}</p>
        </div>
    );
}
