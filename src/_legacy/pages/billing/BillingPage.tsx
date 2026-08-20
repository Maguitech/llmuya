import { useState, useEffect, useMemo, useCallback } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { confirmDialog, toast } from '../../components/ui/feedback';
import {
    Receipt, Search, Euro, Users, TrendingUp, UserPlus,
    Building2, X, FileDown, Loader2, Save, CheckCircle, Clock,
    Send, Trash2, Ban, Package, Tent, School,
} from 'lucide-react';

interface SummaryRow {
    child_id: string;
    first_name: string;
    last_name: string;
    camp_id: string;
    camp_name: string;
    group_name: string | null;
    weeks: number;
    walkin_days: number;
    walkin_amount: number;
    gross: number;
    beca_type: 'percent' | 'amount' | null;
    beca_value: number;
    beca_amount: number;
    manual_type: 'amount' | 'percent';
    manual_value: number;
    manual_amount: number;
    discount_total: number;
    total: number;
}

interface InvoiceLine {
    kind: 'service' | 'pack_discount' | 'walkin' | 'extra_tshirt' | 'extra_noschool' | 'extra_matricula' | 'extra_vivac';
    service_code: string | null;
    label: string | null;
    qty: number;
    amount: number;
}

interface ChildFlags {
    pack_type: 'pack6' | 'pack8' | null;
    vivac: boolean;
    non_school: boolean;
    family_id: string | null;
    special_quota: boolean;
}

interface InvoiceRec {
    id: string;
    child_id: string;
    total: number;
    status: 'issued' | 'cancelled';
    issued_at: string;
}

interface Payment {
    id: string;
    invoice_id: string;
    amount: number;
    paid_at: string;
    method: 'efectivo' | 'transferencia' | 'bizum' | 'tarjeta';
    note: string | null;
}

const METHODS: { v: Payment['method']; label: string }[] = [
    { v: 'efectivo', label: 'Efectivo' },
    { v: 'transferencia', label: 'Transferencia' },
    { v: 'bizum', label: 'Bizum' },
    { v: 'tarjeta', label: 'Tarjeta' },
];
const methodLabel = (m: string) => METHODS.find(x => x.v === m)?.label ?? m;

const STATUS_META: Record<string, { label: string; cls: string }> = {
    none: { label: 'No emitida', cls: 'bg-gray-100 text-gray-500' },
    issued: { label: 'Emitida', cls: 'bg-amber-100 text-amber-700' },
    partial: { label: 'Parcial', cls: 'bg-blue-100 text-blue-700' },
    paid: { label: 'Pagada', cls: 'bg-green-100 text-green-700' },
    cancelled: { label: 'Anulada', cls: 'bg-gray-100 text-gray-400' },
};

const SERVICE_NAMES: Record<string, string> = {
    ACOLLIDA: 'Acollida', MATINS: 'Matins', MENJADOR: 'Menjador', TARDAS: 'Tardes',
};

const eur = (n: number) =>
    (Number(n) || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

// YYYY-MM -> { start, end } (first and last day of that month)
function monthRange(month: string): { start: string; end: string } {
    const [y, m] = month.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

function lineLabel(l: InvoiceLine): string {
    if (l.kind === 'service') {
        const name = SERVICE_NAMES[l.service_code ?? ''] ?? l.service_code ?? '';
        return `${name} · ${l.qty} setman${l.qty !== 1 ? 'es' : 'a'}`;
    }
    if (l.kind === 'pack_discount') {
        const name = SERVICE_NAMES[l.service_code ?? ''] ?? l.service_code ?? '';
        return `${l.label} (${name})`;
    }
    if (l.kind === 'walkin') return `${l.label} · ${l.qty} día${l.qty !== 1 ? 's' : ''}`;
    if (l.kind === 'extra_tshirt') return `${l.label} × ${l.qty}`;
    return l.label ?? l.kind;
}

export function BillingPage() {
    const { user } = useAuth();
    const { camps } = useDataStore();

    const now = new Date();
    const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    const [campId, setCampId] = useState('');
    const [search, setSearch] = useState('');
    const [rows, setRows] = useState<SummaryRow[]>([]);
    const [invByChild, setInvByChild] = useState<Map<string, InvoiceRec>>(new Map());
    const [payByInv, setPayByInv] = useState<Map<string, Payment[]>>(new Map());
    const [loading, setLoading] = useState(false);

    const { start, end } = useMemo(() => monthRange(month), [month]);

    const loadSummary = useCallback(async () => {
        setLoading(true);
        const [sumRes, invRes] = await Promise.all([
            supabase.rpc('billing_summary', { p_start: start, p_end: end, p_camp_id: campId || null }),
            supabase.from('billing_invoices').select('id, child_id, total, status, issued_at')
                .eq('period_start', start).eq('period_end', end),
        ]);
        if (!sumRes.error && sumRes.data) setRows(sumRes.data as SummaryRow[]);

        const invoices = (invRes.data ?? []) as InvoiceRec[];
        setInvByChild(new Map(invoices.map(i => [i.child_id, i])));

        const invIds = invoices.map(i => i.id);
        if (invIds.length > 0) {
            const { data: pays } = await supabase.from('billing_payments')
                .select('id, invoice_id, amount, paid_at, method, note').in('invoice_id', invIds);
            const map = new Map<string, Payment[]>();
            for (const p of (pays ?? []) as Payment[]) {
                const arr = map.get(p.invoice_id) ?? [];
                arr.push(p);
                map.set(p.invoice_id, arr);
            }
            setPayByInv(map);
        } else {
            setPayByInv(new Map());
        }
        setLoading(false);
    }, [start, end, campId]);

    useEffect(() => { loadSummary(); }, [loadSummary]);

    const paidOfInvoice = useCallback((invId?: string) =>
        (invId ? (payByInv.get(invId) ?? []) : []).reduce((s, p) => s + Number(p.amount), 0), [payByInv]);

    const rowBilling = useCallback((r: SummaryRow) => {
        const inv = invByChild.get(r.child_id);
        const emitted = !!inv && inv.status === 'issued';
        const billTotal = emitted ? Number(inv!.total) : Number(r.total);
        const paid = inv ? paidOfInvoice(inv.id) : 0;
        const pending = Math.max(0, billTotal - paid);
        let status: 'none' | 'cancelled' | 'issued' | 'partial' | 'paid' = 'none';
        if (inv?.status === 'cancelled') status = 'cancelled';
        else if (!inv) status = 'none';
        else if (paid >= billTotal) status = 'paid';
        else if (paid > 0) status = 'partial';
        else status = 'issued';
        return { inv, emitted, billTotal, paid, pending, status };
    }, [invByChild, paidOfInvoice]);

    // ── Dashboard totals ──────────────────────────────────────────────────────
    const totals = useMemo(() => {
        let total = 0, walkin = 0, discount = 0, paid = 0, pending = 0;
        for (const r of rows) {
            const b = rowBilling(r);
            total += b.billTotal;
            walkin += Number(r.walkin_amount);
            discount += Number(r.discount_total);
            paid += b.paid;
            pending += b.pending;
        }
        const kids = rows.length;
        return { total, walkin, discount, paid, pending, kids, avg: kids ? total / kids : 0 };
    }, [rows, rowBilling]);

    const byCamp = useMemo(() => {
        const m = new Map<string, { name: string; total: number; kids: number }>();
        for (const r of rows) {
            const cur = m.get(r.camp_id) ?? { name: r.camp_name, total: 0, kids: 0 };
            cur.total += Number(rowBilling(r).billTotal);
            cur.kids += 1;
            m.set(r.camp_id, cur);
        }
        return [...m.values()].sort((a, b) => b.total - a.total);
    }, [rows, rowBilling]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter(r => `${r.first_name} ${r.last_name}`.toLowerCase().includes(q));
    }, [rows, search]);

    const monthLabel = new Date(start + 'T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

    // ── Invoice modal ─────────────────────────────────────────────────────────
    const [invoice, setInvoice] = useState<SummaryRow | null>(null);
    const [lines, setLines] = useState<InvoiceLine[]>([]);
    const [flags, setFlags] = useState<ChildFlags | null>(null);
    const [invLoading, setInvLoading] = useState(false);
    const [discType, setDiscType] = useState<'amount' | 'percent'>('amount');
    const [discValue, setDiscValue] = useState('0');
    const [discNote, setDiscNote] = useState('');
    const [saving, setSaving] = useState(false);

    // Payments / invoice emission
    const todayStr = new Date().toISOString().split('T')[0];
    const [emitting, setEmitting] = useState(false);
    const [payAmount, setPayAmount] = useState('');
    const [payMethod, setPayMethod] = useState<Payment['method']>('efectivo');
    const [payDate, setPayDate] = useState(todayStr);
    const [payNote, setPayNote] = useState('');
    const [payBusy, setPayBusy] = useState(false);

    const loadInvoiceLines = useCallback(async (childId: string) => {
        const [linesRes, childRes, famRes] = await Promise.all([
            supabase.rpc('billing_invoice', { p_child_id: childId, p_start: start, p_end: end }),
            supabase.from('children').select('pack_type, vivac, non_school').eq('id', childId).single(),
            supabase.from('children_families').select('family_id, families(special_quota)')
                .eq('child_id', childId).order('is_primary', { ascending: false }).limit(1).maybeSingle(),
        ]);
        setLines((linesRes.data ?? []) as InvoiceLine[]);
        const fam = famRes.data as { family_id: string; families: { special_quota: boolean } | null } | null;
        setFlags({
            pack_type: (childRes.data?.pack_type as ChildFlags['pack_type']) ?? null,
            vivac: !!childRes.data?.vivac,
            non_school: !!childRes.data?.non_school,
            family_id: fam?.family_id ?? null,
            special_quota: !!fam?.families?.special_quota,
        });
    }, [start, end]);

    const openInvoice = async (row: SummaryRow) => {
        setInvoice(row);
        setDiscType(row.manual_type ?? 'amount');
        setDiscValue(String(row.manual_value ?? 0));
        setDiscNote('');
        setInvLoading(true);
        await loadInvoiceLines(row.child_id);
        setInvLoading(false);
    };

    const updateFlag = async (patch: Partial<Pick<ChildFlags, 'pack_type' | 'vivac' | 'non_school'>>) => {
        if (!invoice) return;
        const { error } = await supabase.from('children').update(patch).eq('id', invoice.child_id);
        if (error) { toast.error(error.message); return; }
        await Promise.all([loadInvoiceLines(invoice.child_id), loadSummary()]);
        toast.success('Actualizado');
    };

    const updateSpecialQuota = async (value: boolean) => {
        if (!invoice || !flags?.family_id) return;
        const { error } = await supabase.from('families').update({ special_quota: value }).eq('id', flags.family_id);
        if (error) { toast.error(error.message); return; }
        await Promise.all([loadInvoiceLines(invoice.child_id), loadSummary()]);
        toast.success('Cuota especial actualizada');
    };

    const invSubtotal = useMemo(() => lines.reduce((s, l) => s + Number(l.amount), 0), [lines]);
    const becaAmount = useMemo(() => {
        if (!invoice?.beca_type) return 0;
        return invoice.beca_type === 'percent'
            ? Math.round(invSubtotal * Number(invoice.beca_value)) / 100
            : Math.min(Number(invoice.beca_value), invSubtotal);
    }, [invoice, invSubtotal]);
    const manualDiscount = useMemo(() => {
        const v = parseFloat(discValue) || 0;
        return discType === 'percent'
            ? Math.round(invSubtotal * v) / 100
            : Math.min(v, invSubtotal);
    }, [discType, discValue, invSubtotal]);
    const invDiscountTotal = Math.min(invSubtotal, becaAmount + manualDiscount);
    const invTotal = invSubtotal - invDiscountTotal;

    const invRec = invoice ? invByChild.get(invoice.child_id) : undefined;
    const invPayments = invRec ? (payByInv.get(invRec.id) ?? []) : [];
    const invB = invoice ? rowBilling(invoice) : null;

    const saveDiscount = async () => {
        if (!invoice || !user?.organization_id) return;
        setSaving(true);
        const { error } = await supabase.from('billing_adjustments').upsert({
            organization_id: user.organization_id,
            child_id: invoice.child_id,
            period_start: start,
            period_end: end,
            discount_type: discType,
            discount_value: parseFloat(discValue) || 0,
            note: discNote || null,
            created_by: user.id,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'child_id,period_start,period_end' });
        setSaving(false);
        if (!error) {
            toast.success('Descuento guardado');
            await loadSummary();
        }
    };

    const emitInvoice = async (): Promise<string | null> => {
        if (!invoice) return null;
        setEmitting(true);
        const { data, error } = await supabase.rpc('emit_billing_invoice', {
            p_child_id: invoice.child_id, p_start: start, p_end: end,
        });
        setEmitting(false);
        if (error) { toast.error(error.message); return null; }
        await loadSummary();
        return data as string;
    };

    const addPayment = async () => {
        if (!invoice || !user?.organization_id) return;
        const amt = parseFloat(payAmount);
        if (!amt || amt <= 0) return;
        setPayBusy(true);
        let invId = invByChild.get(invoice.child_id)?.id ?? null;
        if (!invId) invId = await emitInvoice(); // auto-emitir al primer pago
        if (invId) {
            await supabase.from('billing_payments').insert({
                organization_id: user.organization_id,
                invoice_id: invId,
                amount: amt,
                paid_at: payDate,
                method: payMethod,
                note: payNote || null,
                created_by: user.id,
            });
            setPayAmount(''); setPayNote('');
            await loadSummary();
            toast.success('Pago registrado');
        }
        setPayBusy(false);
    };

    const deletePayment = async (id: string) => {
        await supabase.from('billing_payments').delete().eq('id', id);
        await loadSummary();
    };

    const cancelInvoice = async () => {
        if (!invoice) return;
        const invId = invByChild.get(invoice.child_id)?.id;
        if (!invId) return;
        const ok = await confirmDialog({
            title: '¿Anular esta factura?',
            message: 'Se conservan los pagos registrados.',
            confirmLabel: 'Anular',
            tone: 'danger',
        });
        if (!ok) return;
        await supabase.from('billing_invoices').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', invId);
        await loadSummary();
    };

    const downloadPdf = () => {
        if (!invoice) return;
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const mx = 40;
        doc.setFontSize(16);
        doc.text('Ticket de servicios', mx, 44);
        doc.setFontSize(11);
        doc.setTextColor(90);
        doc.text(`${invoice.first_name} ${invoice.last_name}  ·  ${invoice.camp_name}${invoice.group_name ? ' · ' + invoice.group_name : ''}`, mx, 64);
        doc.text(`Periodo: ${monthLabel}`, mx, 80);
        doc.setTextColor(0);

        autoTable(doc, {
            startY: 100,
            head: [['Concepto', 'Cant.', 'Importe']],
            body: lines.map(l => [lineLabel(l), String(l.qty), eur(l.amount)]),
            styles: { fontSize: 9, cellPadding: 4 },
            headStyles: { fillColor: [243, 244, 246], textColor: 40, fontStyle: 'bold' },
            columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right', fontStyle: 'bold' } },
            didParseCell: (data) => {
                if (data.section !== 'body') return;
                const l = lines[data.row.index];
                if (l && Number(l.amount) < 0) data.cell.styles.textColor = [185, 28, 28];
            },
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let y = (doc as any).lastAutoTable.finalY + 24;
        const right = 555;
        doc.setFontSize(11);
        doc.text('Subtotal', right - 140, y); doc.text(eur(invSubtotal), right, y, { align: 'right' });
        const discLine = (label: string, amount: number) => {
            y += 18;
            doc.setTextColor(185, 28, 28);
            doc.text(label, right - 200, y);
            doc.text(`- ${eur(amount)}`, right, y, { align: 'right' });
            doc.setTextColor(0);
        };
        if (becaAmount > 0) discLine(`Beca${invoice.beca_type === 'percent' ? ` (-${invoice.beca_value}%)` : ''}`, becaAmount);
        if (manualDiscount > 0) discLine(`Descuento manual${discType === 'percent' ? ` (${discValue}%)` : ''}`, manualDiscount);
        y += 22;
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.text('TOTAL', right - 140, y); doc.text(eur(invTotal), right, y, { align: 'right' });
        doc.setFont('helvetica', 'normal');

        const safe = (s: string) => s.normalize('NFD').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
        doc.save(`Ticket_${safe(invoice.first_name + '_' + invoice.last_name)}_${month}.pdf`);
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <Receipt className="w-6 h-6 text-indigo-600" /> Facturación
                    </h1>
                    <p className="text-gray-500">Cuotas semanales según tarifa 2026 · {monthLabel}</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <input
                        type="month"
                        value={month}
                        onChange={e => setMonth(e.target.value)}
                        className="input !py-2 w-auto"
                    />
                    <select
                        value={campId}
                        onChange={e => setCampId(e.target.value)}
                        className="input !py-2 w-auto"
                    >
                        <option value="">Todos los centros</option>
                        {camps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </div>
            </div>

            {/* Stat cards */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard icon={<Euro className="w-6 h-6" />} color="indigo"
                    value={eur(totals.total)} label="Total a cobrar" />
                <StatCard icon={<CheckCircle className="w-6 h-6" />} color="emerald"
                    value={eur(totals.paid)} label="Cobrado" />
                <StatCard icon={<Clock className="w-6 h-6" />} color="rose"
                    value={eur(totals.pending)} label="Pendiente" />
                <StatCard icon={<Users className="w-6 h-6" />} color="blue"
                    value={String(totals.kids)} label="Niños facturados" />
                <StatCard icon={<TrendingUp className="w-6 h-6" />} color="slate"
                    value={eur(totals.avg)} label="Media por niño" />
                <StatCard icon={<UserPlus className="w-6 h-6" />} color="amber"
                    value={eur(totals.walkin)} label="Esporádicos" />
            </div>

            {/* By camp + search */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="card lg:col-span-1">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Por centro</h3>
                    {byCamp.length === 0 ? (
                        <p className="text-sm text-gray-400">Sin datos</p>
                    ) : (
                        <div className="space-y-2">
                            {byCamp.map(c => (
                                <div key={c.name} className="flex items-center justify-between text-sm">
                                    <span className="flex items-center gap-1.5 text-gray-700">
                                        <Building2 className="w-3.5 h-3.5 text-gray-400" /> {c.name}
                                    </span>
                                    <span className="font-semibold text-gray-900">{eur(c.total)} <span className="text-gray-400 font-normal">· {c.kids}</span></span>
                                </div>
                            ))}
                            {totals.discount > 0 && (
                                <div className="flex items-center justify-between text-sm pt-2 mt-2 border-t border-gray-100 text-red-600">
                                    <span>Descuentos aplicados</span>
                                    <span className="font-semibold">- {eur(totals.discount)}</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Children table */}
                <div className="card lg:col-span-2 p-0 overflow-hidden">
                    <div className="p-3 border-b border-gray-100">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar niño..."
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="input pl-9 !py-2"
                            />
                        </div>
                    </div>

                    {loading ? (
                        <div className="py-16 text-center text-gray-400">
                            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" /> Calculando...
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="py-16 text-center text-gray-400">Sin resultados para este periodo</div>
                    ) : (
                        <div className="overflow-x-auto max-h-[560px]">
                            <table className="w-full text-sm min-w-[560px]">
                                <thead className="sticky top-0 bg-gray-50">
                                    <tr className="text-left text-xs text-gray-500 uppercase tracking-wide">
                                        <th className="p-3">Niño</th>
                                        <th className="p-3">Centro</th>
                                        <th className="p-3 text-right">Total</th>
                                        <th className="p-3 text-right">Pendiente</th>
                                        <th className="p-3">Estado</th>
                                        <th className="p-3"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {filtered.map(r => {
                                        const b = rowBilling(r);
                                        const meta = STATUS_META[b.status];
                                        return (
                                            <tr key={r.child_id + r.camp_id} className="hover:bg-gray-50">
                                                <td className="p-3">
                                                    <span className="font-medium text-gray-900">{r.last_name}, {r.first_name}</span>
                                                    {r.group_name && <span className="text-gray-400"> · {r.group_name}</span>}
                                                    {r.walkin_days > 0 && (
                                                        <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-700">
                                                            <UserPlus className="w-3 h-3" />{r.walkin_days}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-gray-500">{r.camp_name}</td>
                                                <td className="p-3 text-right font-semibold text-gray-900">
                                                    {eur(b.billTotal)}
                                                    {r.discount_total > 0 && (
                                                        <span className="block text-[11px] text-red-500 font-normal line-through">{eur(r.gross)}</span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-right">
                                                    {b.pending > 0
                                                        ? <span className="text-rose-600 font-medium">{eur(b.pending)}</span>
                                                        : <span className="text-gray-300">—</span>}
                                                </td>
                                                <td className="p-3">
                                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${meta.cls}`}>{meta.label}</span>
                                                </td>
                                                <td className="p-3 text-right">
                                                    <button
                                                        onClick={() => openInvoice(r)}
                                                        className="text-indigo-600 hover:text-indigo-800 text-xs font-medium"
                                                    >
                                                        Ver ticket
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* Invoice modal */}
            {invoice && (
                <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setInvoice(null)}>
                    <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <div className="flex items-start justify-between p-5 border-b border-gray-100">
                            <div>
                                <h2 className="text-lg font-bold text-gray-900">{invoice.first_name} {invoice.last_name}</h2>
                                <p className="text-sm text-gray-500">{invoice.camp_name}{invoice.group_name ? ` · ${invoice.group_name}` : ''} · {monthLabel}</p>
                            </div>
                            <button onClick={() => setInvoice(null)} className="text-gray-400 hover:text-gray-600" aria-label="Cerrar">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            {invLoading ? (
                                <div className="py-10 text-center text-gray-400"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
                            ) : (
                                <>
                                    {/* Flags: pack / cuota especial / vivac / no escolar */}
                                    {flags && (
                                        <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                                            <label className="inline-flex items-center gap-1.5 text-gray-700">
                                                <Package className="w-4 h-4 text-indigo-500" />
                                                <select
                                                    value={flags.pack_type ?? ''}
                                                    onChange={e => updateFlag({ pack_type: (e.target.value || null) as ChildFlags['pack_type'] })}
                                                    className="input !py-1 !px-2 text-sm w-auto"
                                                >
                                                    <option value="">Sin pack</option>
                                                    <option value="pack6">Pack 6 setmanes</option>
                                                    <option value="pack8">Pack 8 setmanes</option>
                                                </select>
                                            </label>
                                            <label className="inline-flex items-center gap-1.5 text-gray-700 cursor-pointer">
                                                <input type="checkbox" checked={flags.special_quota}
                                                    onChange={e => updateSpecialQuota(e.target.checked)} />
                                                Cuota especial (monop./numerosa)
                                            </label>
                                            <label className="inline-flex items-center gap-1.5 text-gray-700 cursor-pointer">
                                                <Tent className="w-4 h-4 text-indigo-500" />
                                                <input type="checkbox" checked={flags.vivac}
                                                    onChange={e => updateFlag({ vivac: e.target.checked })} />
                                                Vivac (11€)
                                            </label>
                                            <label className="inline-flex items-center gap-1.5 text-gray-700 cursor-pointer">
                                                <School className="w-4 h-4 text-indigo-500" />
                                                <input type="checkbox" checked={flags.non_school}
                                                    onChange={e => updateFlag({ non_school: e.target.checked })} />
                                                No escolar (+5€)
                                            </label>
                                        </div>
                                    )}

                                    {/* Lines */}
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="text-left text-xs text-gray-500 uppercase border-b border-gray-100">
                                                <th className="py-2">Concepto</th>
                                                <th className="py-2 text-right">Importe</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-50">
                                            {lines.map((l, i) => (
                                                <tr key={i}>
                                                    <td className={`py-2 ${Number(l.amount) < 0 ? 'text-red-700' : 'text-gray-800'} font-medium`}>
                                                        {lineLabel(l)}
                                                    </td>
                                                    <td className={`py-2 text-right font-semibold ${Number(l.amount) < 0 ? 'text-red-700' : 'text-gray-900'}`}>
                                                        {eur(l.amount)}
                                                    </td>
                                                </tr>
                                            ))}
                                            {lines.length === 0 && (
                                                <tr><td colSpan={2} className="py-6 text-center text-gray-400">Sin conceptos este periodo</td></tr>
                                            )}
                                        </tbody>
                                    </table>

                                    {/* Discount editor (manual) */}
                                    <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                                        <p className="text-sm font-semibold text-gray-700">Descuento manual</p>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <select value={discType} onChange={e => setDiscType(e.target.value as 'amount' | 'percent')} className="input !py-1.5 w-auto text-sm">
                                                <option value="amount">€ fijo</option>
                                                <option value="percent">% porcentaje</option>
                                            </select>
                                            <input
                                                type="number" min="0" step="0.01"
                                                value={discValue}
                                                onChange={e => setDiscValue(e.target.value)}
                                                className="input !py-1.5 w-28 text-sm"
                                            />
                                            <input
                                                type="text" placeholder="Motivo (opcional)"
                                                value={discNote}
                                                onChange={e => setDiscNote(e.target.value)}
                                                className="input !py-1.5 flex-1 min-w-[140px] text-sm"
                                            />
                                            <button onClick={saveDiscount} disabled={saving} className="btn-secondary text-sm py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50">
                                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                Guardar
                                            </button>
                                        </div>
                                    </div>

                                    {/* Totals */}
                                    <div className="space-y-1 text-sm">
                                        <div className="flex justify-between text-gray-600">
                                            <span>Subtotal</span><span>{eur(invSubtotal)}</span>
                                        </div>
                                        {becaAmount > 0 && (
                                            <div className="flex justify-between text-red-600">
                                                <span>Beca{invoice.beca_type === 'percent' ? ` (−${invoice.beca_value}%)` : ''}</span>
                                                <span>- {eur(becaAmount)}</span>
                                            </div>
                                        )}
                                        {manualDiscount > 0 && (
                                            <div className="flex justify-between text-red-600">
                                                <span>Descuento manual{discType === 'percent' ? ` (${discValue}%)` : ''}</span>
                                                <span>- {eur(manualDiscount)}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between text-lg font-bold text-gray-900 pt-2 border-t border-gray-200">
                                            <span>TOTAL</span><span>{eur(invTotal)}</span>
                                        </div>
                                    </div>

                                    {/* ── Cobro ─────────────────────────────────────── */}
                                    {invB && (
                                        <div className="border-t border-gray-100 pt-4 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <h3 className="font-semibold text-gray-900">Cobro</h3>
                                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_META[invB.status].cls}`}>
                                                    {STATUS_META[invB.status].label}
                                                </span>
                                            </div>

                                            {invB.status === 'none' ? (
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <button onClick={emitInvoice} disabled={emitting} className="btn-secondary text-sm py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50">
                                                        {emitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                                        Emitir factura
                                                    </button>
                                                    <span className="text-xs text-gray-500">Congela el total actual ({eur(invTotal)}) para poder cobrarlo.</span>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="grid grid-cols-3 gap-2 text-sm">
                                                        <div><p className="text-gray-500 text-xs">Total factura</p><p className="font-semibold">{eur(invRec?.total ?? 0)}</p></div>
                                                        <div><p className="text-gray-500 text-xs">Cobrado</p><p className="font-semibold text-emerald-600">{eur(invB.paid)}</p></div>
                                                        <div><p className="text-gray-500 text-xs">Pendiente</p><p className="font-semibold text-rose-600">{eur(invB.pending)}</p></div>
                                                    </div>

                                                    {invPayments.length > 0 && (
                                                        <div className="divide-y divide-gray-50 border border-gray-100 rounded-lg">
                                                            {invPayments.map(p => (
                                                                <div key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                                                                    <span className="font-medium text-gray-900">{eur(p.amount)}</span>
                                                                    <span className="text-gray-400">·</span>
                                                                    <span className="text-gray-600">{methodLabel(p.method)}</span>
                                                                    <span className="text-gray-400">· {new Date(p.paid_at + 'T12:00:00').toLocaleDateString('es-ES')}</span>
                                                                    {p.note && <span className="text-gray-400 truncate">· {p.note}</span>}
                                                                    <button onClick={() => deletePayment(p.id)} className="ml-auto text-gray-300 hover:text-red-600" title="Eliminar pago" aria-label="Eliminar pago">
                                                                        <Trash2 className="w-4 h-4" />
                                                                    </button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}

                                                    <div className="flex items-center gap-2">
                                                        <button onClick={cancelInvoice} className="text-xs text-gray-400 hover:text-red-600 inline-flex items-center gap-1">
                                                            <Ban className="w-3.5 h-3.5" /> Anular factura
                                                        </button>
                                                        <button onClick={emitInvoice} disabled={emitting} className="text-xs text-gray-400 hover:text-indigo-600 inline-flex items-center gap-1 disabled:opacity-50">
                                                            {emitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Actualizar importe
                                                        </button>
                                                    </div>
                                                </>
                                            )}

                                            {/* Registrar pago (auto-emite si aún no se emitió) */}
                                            {invB.status !== 'cancelled' && (
                                                <div className="bg-gray-50 rounded-xl p-3 flex items-center gap-2 flex-wrap">
                                                    <div className="relative">
                                                        <input type="number" min="0" step="0.01" placeholder="Importe"
                                                            value={payAmount} onChange={e => setPayAmount(e.target.value)}
                                                            className="input !py-1.5 w-28 pr-6 text-sm" />
                                                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">€</span>
                                                    </div>
                                                    <input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} className="input !py-1.5 w-auto text-sm" />
                                                    <select value={payMethod} onChange={e => setPayMethod(e.target.value as Payment['method'])} className="input !py-1.5 w-auto text-sm">
                                                        {METHODS.map(m => <option key={m.v} value={m.v}>{m.label}</option>)}
                                                    </select>
                                                    <input type="text" placeholder="Nota (opcional)" value={payNote} onChange={e => setPayNote(e.target.value)} className="input !py-1.5 flex-1 min-w-[120px] text-sm" />
                                                    <button onClick={addPayment} disabled={payBusy || !parseFloat(payAmount)} className="btn-primary text-sm py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50">
                                                        {payBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Euro className="w-4 h-4" />} Registrar pago
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="flex justify-end pt-2">
                                        <button onClick={downloadPdf} className="btn-primary inline-flex items-center gap-2">
                                            <FileDown className="w-4 h-4" /> Descargar PDF
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function StatCard({ icon, value, label, color }: { icon: React.ReactNode; value: string; label: string; color: string }) {
    const map: Record<string, string> = {
        indigo: 'bg-indigo-50 border-indigo-200 text-indigo-700',
        blue: 'bg-blue-50 border-blue-200 text-blue-700',
        emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
        amber: 'bg-amber-50 border-amber-200 text-amber-700',
        rose: 'bg-rose-50 border-rose-200 text-rose-700',
        slate: 'bg-slate-50 border-slate-200 text-slate-700',
    };
    return (
        <div className={`card !p-4 border ${map[color]}`}>
            <div className="flex items-center gap-3">
                <div className="flex-shrink-0">{icon}</div>
                <div className="min-w-0">
                    <p className="text-lg sm:text-xl font-bold truncate">{value}</p>
                    <p className="text-xs opacity-80">{label}</p>
                </div>
            </div>
        </div>
    );
}
