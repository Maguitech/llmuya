import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabase';
import {
    Loader2, Plus, Trash2, ChevronRight, ChevronLeft, CheckCircle,
    UserPlus, Users, CalendarDays, ShoppingBag, Lock, ClipboardCheck, Shirt,
} from 'lucide-react';

// ── Types ────────────────────────────────────────────────────────────────────
interface CatCamp { id: string; name: string; weeks: { id: string; name: string; start_date: string; end_date: string }[]; }
interface CatService { id: string; code: string; name: string; price_per_day: number; price_per_week?: number; time_start: string; time_end: string; }
interface Catalog { enabled: boolean; organization_id?: string; camps?: CatCamp[]; services?: CatService[]; }

// Tarifa semanal 2026 (QUOTES PDF): semana 1 (22-26 jun, 4 días) reducida;
// agosto Matins 52€. El precio es por SEMANA, no por día.
function weekPrice(code: string, weekStart: string): number {
    const w1 = weekStart === '2026-06-22';
    const august = weekStart >= '2026-08-01';
    switch (code) {
        case 'ACOLLIDA': return w1 ? 12 : 15;
        case 'MATINS': return w1 ? 46 : august ? 52 : 57;
        case 'MENJADOR': return w1 ? 33 : 41;
        case 'TARDAS': return w1 ? 20 : 25;
        default: return 0;
    }
}

interface ChildForm {
    first_name: string; last_name: string; birth_date: string;
    school: string; grade: string; tshirt_size: string; extra_tshirt_sizes: string[];
    allergies: string; allergies_details: string; medications: string;
    chronic: boolean; chronic_details: string; vaccinations_complete: boolean;
    notes: string;
    camp_id: string;
    // sel[week_id][service_id] = days[]
    sel: Record<string, Record<string, number[]>>;
}

const TSHIRT_SIZES = ['4', '6', '8', '10', '12', '14', 'XS', 'S', 'M', 'L', 'XL'];
const eur = (n: number) => (Number(n) || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

const emptyChild = (): ChildForm => ({
    first_name: '', last_name: '', birth_date: '', school: '', grade: '', tshirt_size: '',
    extra_tshirt_sizes: [], allergies: '', allergies_details: '', medications: '',
    chronic: false, chronic_details: '', vaccinations_complete: true, notes: '',
    camp_id: '', sel: {},
});

export function PublicEnrollmentPage() {
    const { t, i18n } = useTranslation();
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const [step, setStep] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    // The enrollment audience is Catalan-speaking: default to CA on first visit
    // (the toggle persists the choice via the i18next localStorage detector).
    useEffect(() => {
        if (!localStorage.getItem('i18nextLng')) i18n.changeLanguage('ca');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const STEPS = [
        t('publicEnroll.steps.family'), t('publicEnroll.steps.children'), t('publicEnroll.steps.services'),
        t('publicEnroll.steps.account'), t('publicEnroll.steps.summary'),
    ];
    const DAYS: { v: number; label: string }[] = [
        { v: 1, label: t('publicEnroll.days.d1') }, { v: 2, label: t('publicEnroll.days.d2') },
        { v: 3, label: t('publicEnroll.days.d3') }, { v: 4, label: t('publicEnroll.days.d4') },
        { v: 5, label: t('publicEnroll.days.d5') },
    ];

    const [family, setFamily] = useState({
        primary_contact_name: '', primary_contact_relationship: 'mare',
        email: '', email_secondary: '', phone1: '', phone2: '',
        address: '', city: '', postal_code: '', authorized_pickups: '',
        emergency_contact_name: '', emergency_contact_phone: '',
    });
    const [children, setChildren] = useState<ChildForm[]>([emptyChild()]);
    const [account, setAccount] = useState({ password: '', password2: '' });
    const [paymentMethod, setPaymentMethod] = useState('transferencia');

    useEffect(() => {
        supabase.rpc('get_enrollment_catalog').then(({ data }) => setCatalog((data as Catalog) ?? { enabled: false }));
    }, []);

    const svcById = useMemo(() => new Map((catalog?.services ?? []).map(s => [s.id, s])), [catalog]);

    // ── Total (cuota SEMANAL por servicio; los días marcan horario, no precio) ─
    const weekStartById = useMemo(() => {
        const m = new Map<string, string>();
        for (const camp of catalog?.camps ?? []) for (const w of camp.weeks) m.set(w.id, w.start_date);
        return m;
    }, [catalog]);

    const childTotal = (c: ChildForm) => {
        let tt = 0;
        for (const [weekId, wk] of Object.entries(c.sel)) {
            const ws = weekStartById.get(weekId) ?? '';
            for (const sid of Object.keys(wk)) {
                const code = svcById.get(sid)?.code ?? '';
                tt += weekPrice(code, ws);
            }
        }
        return tt;
    };
    const total = useMemo(() => children.reduce((s, c) => s + childTotal(c), 0), [children, svcById]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Mutators ───────────────────────────────────────────────────────────────
    const updChild = (i: number, patch: Partial<ChildForm>) =>
        setChildren(prev => prev.map((c, idx) => idx === i ? { ...c, ...patch } : c));

    const toggleService = (ci: number, weekId: string, serviceId: string) => {
        setChildren(prev => prev.map((c, idx) => {
            if (idx !== ci) return c;
            const sel = { ...c.sel };
            const wk = { ...(sel[weekId] ?? {}) };
            if (wk[serviceId]) delete wk[serviceId];
            else wk[serviceId] = [1, 2, 3, 4, 5];
            if (Object.keys(wk).length === 0) delete sel[weekId];
            else sel[weekId] = wk;
            return { ...c, sel };
        }));
    };
    const toggleDay = (ci: number, weekId: string, serviceId: string, day: number) => {
        setChildren(prev => prev.map((c, idx) => {
            if (idx !== ci) return c;
            const sel = { ...c.sel };
            const wk = { ...(sel[weekId] ?? {}) };
            const days = new Set(wk[serviceId] ?? []);
            if (days.has(day)) days.delete(day); else days.add(day);
            wk[serviceId] = [...days].sort();
            sel[weekId] = wk;
            return { ...c, sel };
        }));
    };

    // ── Validation per step ────────────────────────────────────────────────────
    const canNext = (): boolean => {
        if (step === 0) return !!family.primary_contact_name && !!family.email && !!family.phone1;
        if (step === 1) return children.every(c => c.first_name && c.last_name && c.birth_date);
        if (step === 2) return children.every(c => c.camp_id && Object.keys(c.sel).length > 0);
        if (step === 3) return account.password.length >= 6 && account.password === account.password2;
        return true;
    };

    // ── Submit ─────────────────────────────────────────────────────────────────
    const submit = async () => {
        setSubmitting(true);
        setError('');
        try {
            // 1. Crear cuenta
            const { data: signUp, error: suErr } = await supabase.auth.signUp({
                email: family.email,
                password: account.password,
                options: { data: { full_name: family.primary_contact_name } },
            });
            if (suErr) throw new Error(suErr.message.includes('already') ? t('publicEnroll.err_email_taken') : suErr.message);
            const userId = signUp.user?.id ?? null;

            // 2. Alta
            const payload = {
                user_id: userId,
                payment_method: paymentMethod,
                family,
                children: children.map(c => ({
                    first_name: c.first_name, last_name: c.last_name, birth_date: c.birth_date,
                    school: c.school, grade: c.grade, tshirt_size: c.tshirt_size,
                    extra_tshirt_sizes: c.extra_tshirt_sizes,
                    notes: c.notes,
                    medical: {
                        allergies: c.allergies ? c.allergies.split(',').map(s => s.trim()).filter(Boolean) : [],
                        allergies_details: c.allergies_details,
                        medications: c.medications ? c.medications.split(',').map(s => s.trim()).filter(Boolean) : [],
                        chronic: c.chronic, chronic_details: c.chronic_details,
                        vaccinations_complete: c.vaccinations_complete,
                    },
                    enrollments: [{
                        camp_id: c.camp_id,
                        services: Object.entries(c.sel).flatMap(([weekId, wk]) =>
                            Object.entries(wk).map(([serviceId, days]) => ({ service_id: serviceId, week_id: weekId, days }))
                        ),
                    }],
                })),
            };
            const { error: enrErr } = await supabase.rpc('public_enroll', { p_payload: payload });
            if (enrErr) throw new Error(enrErr.message);
            setDone(true);
        } catch (e) {
            setError(e instanceof Error ? e.message : t('publicEnroll.err_generic'));
        } finally {
            setSubmitting(false);
        }
    };

    // ── Language toggle (shared by all render states) ──────────────────────────
    const langToggle = (
        <div className="flex justify-center gap-1 mb-4" role="group" aria-label="Idioma">
            {(['ca', 'es'] as const).map(l => (
                <button
                    key={l}
                    onClick={() => i18n.changeLanguage(l)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold uppercase transition-colors ${
                        i18n.language.startsWith(l) ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                    }`}
                >
                    {l === 'ca' ? 'Català' : 'Castellano'}
                </button>
            ))}
        </div>
    );

    // ── Render states ──────────────────────────────────────────────────────────
    if (!catalog) {
        return <div className="min-h-screen grid place-items-center"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>;
    }
    if (!catalog.enabled) {
        return (
            <div className="min-h-screen grid place-items-center p-6 text-center">
                <div>
                    {langToggle}
                    <ClipboardCheck className="w-14 h-14 mx-auto text-gray-300 mb-3" />
                    <h1 className="text-xl font-bold text-gray-800">{t('publicEnroll.closed_title')}</h1>
                    <p className="text-gray-500 mt-1">{t('publicEnroll.closed_desc')}</p>
                </div>
            </div>
        );
    }
    if (done) {
        return (
            <div className="min-h-screen grid place-items-center p-6 text-center">
                <div className="max-w-md">
                    <CheckCircle className="w-16 h-16 mx-auto text-green-500 mb-4" />
                    <h1 className="text-2xl font-bold text-gray-900">{t('publicEnroll.done_title')}</h1>
                    <p className="text-gray-600 mt-2">
                        {t('publicEnroll.done_total')} <strong>{eur(total)}</strong>.
                        {paymentMethod !== 'tarjeta' && ` ${t('publicEnroll.done_payment')} ${paymentMethod}.`}
                    </p>
                    <p className="text-gray-500 text-sm mt-3">
                        {t('publicEnroll.done_account', { email: family.email })}
                    </p>
                </div>
            </div>
        );
    }

    const camps = catalog.camps ?? [];
    const services = catalog.services ?? [];

    return (
        <div className="min-h-screen bg-gray-50 py-8 px-4">
            <div className="max-w-3xl mx-auto">
                {langToggle}
                <div className="text-center mb-6">
                    <h1 className="text-2xl font-bold text-gray-900">{t('publicEnroll.title')}</h1>
                    <p className="text-gray-500">{t('publicEnroll.subtitle')}</p>
                </div>

                {/* Stepper */}
                <div className="flex items-center justify-center gap-1 sm:gap-2 mb-6 text-xs sm:text-sm flex-wrap">
                    {STEPS.map((s, i) => (
                        <div key={s} className="flex items-center gap-1 sm:gap-2">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                                step === i ? 'bg-indigo-600 text-white' : step > i ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-500'}`}>{i + 1}</div>
                            <span className={step === i ? 'font-medium text-gray-900' : 'text-gray-400'}>{s}</span>
                            {i < STEPS.length - 1 && <ChevronRight className="w-4 h-4 text-gray-300" />}
                        </div>
                    ))}
                </div>

                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 sm:p-6">
                    {/* STEP 0 — Familia */}
                    {step === 0 && (
                        <div className="space-y-4">
                            <SectionTitle icon={<Users className="w-5 h-5" />} title={t('publicEnroll.family_title')} />
                            <div className="grid sm:grid-cols-2 gap-3">
                                <Field label={t('publicEnroll.contact_name')}><input className="input" value={family.primary_contact_name} onChange={e => setFamily({ ...family, primary_contact_name: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.relationship')}>
                                    <select className="input" value={family.primary_contact_relationship} onChange={e => setFamily({ ...family, primary_contact_relationship: e.target.value })}>
                                        <option value="mare">{t('publicEnroll.rel_mare')}</option>
                                        <option value="pare">{t('publicEnroll.rel_pare')}</option>
                                        <option value="tutor">{t('publicEnroll.rel_tutor')}</option>
                                        <option value="altre">{t('publicEnroll.rel_altre')}</option>
                                    </select>
                                </Field>
                                <Field label={t('publicEnroll.email')}><input type="email" className="input" value={family.email} onChange={e => setFamily({ ...family, email: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.email2')}><input type="email" className="input" value={family.email_secondary} onChange={e => setFamily({ ...family, email_secondary: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.phone')}><input className="input" value={family.phone1} onChange={e => setFamily({ ...family, phone1: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.phone2')}><input className="input" value={family.phone2} onChange={e => setFamily({ ...family, phone2: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.address')}><input className="input" value={family.address} onChange={e => setFamily({ ...family, address: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.city')}><input className="input" value={family.city} onChange={e => setFamily({ ...family, city: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.postal_code')}><input className="input" value={family.postal_code} onChange={e => setFamily({ ...family, postal_code: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.pickups')}><input className="input" value={family.authorized_pickups} onChange={e => setFamily({ ...family, authorized_pickups: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.emergency_name')}><input className="input" value={family.emergency_contact_name} onChange={e => setFamily({ ...family, emergency_contact_name: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.emergency_phone')}><input className="input" value={family.emergency_contact_phone} onChange={e => setFamily({ ...family, emergency_contact_phone: e.target.value })} /></Field>
                            </div>
                        </div>
                    )}

                    {/* STEP 1 — Niños */}
                    {step === 1 && (
                        <div className="space-y-5">
                            <SectionTitle icon={<UserPlus className="w-5 h-5" />} title={t('publicEnroll.children_title')} />
                            {children.map((c, i) => (
                                <div key={i} className="border border-gray-200 rounded-xl p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h3 className="font-semibold text-gray-800">{t('publicEnroll.child_n', { n: i + 1 })}</h3>
                                        {children.length > 1 && (
                                            <button onClick={() => setChildren(children.filter((_, idx) => idx !== i))} className="text-gray-300 hover:text-red-600" aria-label={t('publicEnroll.child_n', { n: i + 1 }) + ' — eliminar'}><Trash2 className="w-4 h-4" /></button>
                                        )}
                                    </div>
                                    <div className="grid sm:grid-cols-2 gap-3">
                                        <Field label={t('publicEnroll.first_name')}><input className="input" value={c.first_name} onChange={e => updChild(i, { first_name: e.target.value })} /></Field>
                                        <Field label={t('publicEnroll.last_name')}><input className="input" value={c.last_name} onChange={e => updChild(i, { last_name: e.target.value })} /></Field>
                                        <Field label={t('publicEnroll.birth_date')}><input type="date" className="input" value={c.birth_date} onChange={e => updChild(i, { birth_date: e.target.value })} /></Field>
                                        <Field label={t('publicEnroll.school')}><input className="input" value={c.school} onChange={e => updChild(i, { school: e.target.value })} /></Field>
                                        <Field label={t('publicEnroll.grade')}><input className="input" value={c.grade} onChange={e => updChild(i, { grade: e.target.value })} /></Field>
                                        <Field label={t('publicEnroll.tshirt')}>
                                            <select className="input" value={c.tshirt_size} onChange={e => updChild(i, { tshirt_size: e.target.value })}>
                                                <option value="">—</option>{TSHIRT_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
                                            </select>
                                        </Field>
                                    </div>

                                    {/* Camisetas extra */}
                                    <div className="bg-gray-50 rounded-lg p-3">
                                        <div className="flex items-center gap-2 mb-2 text-sm font-medium text-gray-700"><Shirt className="w-4 h-4" /> {t('publicEnroll.extra_tshirts')}</div>
                                        {c.extra_tshirt_sizes.length > 0 && (
                                            <div className="flex flex-wrap gap-2 mb-2">
                                                {c.extra_tshirt_sizes.map((sz, si) => (
                                                    <span key={si} className="inline-flex items-center gap-1 bg-white border border-gray-200 rounded-full px-2 py-0.5 text-sm">
                                                        {t('publicEnroll.size')} {sz}
                                                        <button onClick={() => updChild(i, { extra_tshirt_sizes: c.extra_tshirt_sizes.filter((_, x) => x !== si) })} className="text-gray-400 hover:text-red-600" aria-label={`${t('publicEnroll.size')} ${sz} ×`}>×</button>
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        <div className="flex items-center gap-2">
                                            <select className="input !py-1.5 w-auto text-sm" defaultValue=""
                                                onChange={e => { if (e.target.value) { updChild(i, { extra_tshirt_sizes: [...c.extra_tshirt_sizes, e.target.value] }); e.target.value = ''; } }}>
                                                <option value="">{t('publicEnroll.extra_add')}</option>{TSHIRT_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
                                            </select>
                                        </div>
                                    </div>

                                    {/* Médico */}
                                    <div className="grid sm:grid-cols-2 gap-3">
                                        <Field label={t('publicEnroll.allergies')}><input className="input" value={c.allergies} onChange={e => updChild(i, { allergies: e.target.value })} placeholder={t('publicEnroll.allergies_ph')} /></Field>
                                        <Field label={t('publicEnroll.allergies_details')}><input className="input" value={c.allergies_details} onChange={e => updChild(i, { allergies_details: e.target.value })} /></Field>
                                        <Field label={t('publicEnroll.medications')}><input className="input" value={c.medications} onChange={e => updChild(i, { medications: e.target.value })} /></Field>
                                        <div className="flex items-end gap-4 pb-1">
                                            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={c.chronic} onChange={e => updChild(i, { chronic: e.target.checked })} /> {t('publicEnroll.chronic')}</label>
                                            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={c.vaccinations_complete} onChange={e => updChild(i, { vaccinations_complete: e.target.checked })} /> {t('publicEnroll.vaccines')}</label>
                                        </div>
                                        {c.chronic && <Field label={t('publicEnroll.chronic_details')}><input className="input" value={c.chronic_details} onChange={e => updChild(i, { chronic_details: e.target.value })} /></Field>}
                                    </div>
                                </div>
                            ))}
                            <button onClick={() => setChildren([...children, emptyChild()])} className="btn-secondary inline-flex items-center gap-2">
                                <Plus className="w-4 h-4" /> {t('publicEnroll.add_sibling')}
                            </button>
                        </div>
                    )}

                    {/* STEP 2 — Servicios */}
                    {step === 2 && (
                        <div className="space-y-5">
                            <SectionTitle icon={<CalendarDays className="w-5 h-5" />} title={t('publicEnroll.services_title')} />
                            {children.map((c, i) => {
                                const camp = camps.find(cc => cc.id === c.camp_id);
                                return (
                                    <div key={i} className="border border-gray-200 rounded-xl p-4 space-y-3">
                                        <h3 className="font-semibold text-gray-800">{c.first_name || t('publicEnroll.child_n', { n: i + 1 })}</h3>
                                        <Field label={t('publicEnroll.center')}>
                                            <select className="input" value={c.camp_id} onChange={e => updChild(i, { camp_id: e.target.value, sel: {} })}>
                                                <option value="">{t('publicEnroll.center_ph')}</option>
                                                {camps.map(cc => <option key={cc.id} value={cc.id}>{cc.name}</option>)}
                                            </select>
                                        </Field>
                                        {camp && (
                                            <div className="space-y-2">
                                                {camp.weeks.map(w => {
                                                    const wk = c.sel[w.id] ?? {};
                                                    const active = Object.keys(wk).length > 0;
                                                    return (
                                                        <div key={w.id} className={`rounded-lg border p-3 ${active ? 'border-indigo-200 bg-indigo-50/40' : 'border-gray-200'}`}>
                                                            <p className="text-sm font-medium text-gray-800">{w.name} <span className="text-gray-400 font-normal">({w.start_date.slice(5).split('-').reverse().join('/')}–{w.end_date.slice(5).split('-').reverse().join('/')})</span></p>
                                                            <div className="mt-2 flex flex-wrap gap-2">
                                                                {services.map(s => {
                                                                    const on = !!wk[s.id];
                                                                    return (
                                                                        <button key={s.id} onClick={() => toggleService(i, w.id, s.id)}
                                                                            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-200'}`}>
                                                                            {s.name} · {eur(weekPrice(s.code, w.start_date))}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                            {active && (
                                                                <div className="mt-2 space-y-1">
                                                                    {Object.keys(wk).map(sid => (
                                                                        <div key={sid} className="flex items-center gap-2 text-xs">
                                                                            <span className="text-gray-500 w-20 truncate">{svcById.get(sid)?.name}</span>
                                                                            {DAYS.map(d => (
                                                                                <button key={d.v} onClick={() => toggleDay(i, w.id, sid, d.v)}
                                                                                    className={`w-6 h-6 rounded ${wk[sid].includes(d.v) ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-400'}`}>{d.label}</button>
                                                                            ))}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        <p className="text-right text-sm text-gray-600">{t('publicEnroll.subtotal')}: <strong>{eur(childTotal(c))}</strong></p>
                                    </div>
                                );
                            })}
                            <div className="text-right text-lg font-bold text-gray-900">{t('publicEnroll.total_estimate')}: {eur(total)}</div>
                        </div>
                    )}

                    {/* STEP 3 — Cuenta */}
                    {step === 3 && (
                        <div className="space-y-4">
                            <SectionTitle icon={<Lock className="w-5 h-5" />} title={t('publicEnroll.account_title')} />
                            <p className="text-sm text-gray-500">{t('publicEnroll.account_desc', { email: family.email })}</p>
                            <div className="grid sm:grid-cols-2 gap-3">
                                <Field label={t('publicEnroll.password')}><input type="password" className="input" value={account.password} onChange={e => setAccount({ ...account, password: e.target.value })} /></Field>
                                <Field label={t('publicEnroll.password2')}><input type="password" className="input" value={account.password2} onChange={e => setAccount({ ...account, password2: e.target.value })} /></Field>
                            </div>
                            {account.password && account.password2 && account.password !== account.password2 && (
                                <p className="text-sm text-red-600">{t('publicEnroll.password_mismatch')}</p>
                            )}
                        </div>
                    )}

                    {/* STEP 4 — Resumen */}
                    {step === 4 && (
                        <div className="space-y-4">
                            <SectionTitle icon={<ShoppingBag className="w-5 h-5" />} title={t('publicEnroll.summary_title')} />
                            <div className="space-y-2">
                                {children.map((c, i) => (
                                    <div key={i} className="flex justify-between text-sm border-b border-gray-50 pb-2">
                                        <span className="text-gray-700">{c.first_name} {c.last_name} <span className="text-gray-400">· {camps.find(cc => cc.id === c.camp_id)?.name}</span></span>
                                        <span className="font-medium">{eur(childTotal(c))}</span>
                                    </div>
                                ))}
                                <div className="flex justify-between text-lg font-bold pt-1"><span>{t('publicEnroll.total')}</span><span>{eur(total)}</span></div>
                            </div>

                            <div>
                                <p className="text-sm font-medium text-gray-700 mb-2">{t('publicEnroll.payment_method')}</p>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {[
                                        { v: 'transferencia', label: t('publicEnroll.pay_transfer') }, { v: 'bizum', label: t('publicEnroll.pay_bizum') },
                                        { v: 'efectivo', label: t('publicEnroll.pay_cash') }, { v: 'tarjeta', label: t('publicEnroll.pay_card'), disabled: true },
                                    ].map(m => (
                                        <button key={m.v} disabled={m.disabled} onClick={() => setPaymentMethod(m.v)}
                                            className={`px-3 py-2 rounded-lg border text-sm ${paymentMethod === m.v ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600'} ${m.disabled ? 'opacity-40 cursor-not-allowed' : ''}`}>
                                            {m.label}
                                        </button>
                                    ))}
                                </div>
                                <p className="text-xs text-gray-400 mt-2">{t('publicEnroll.payment_note')}</p>
                            </div>

                            {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
                        </div>
                    )}

                    {/* Nav buttons */}
                    <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-100">
                        <button onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0}
                            className="btn-secondary inline-flex items-center gap-1.5 disabled:opacity-40"><ChevronLeft className="w-4 h-4" /> {t('publicEnroll.back')}</button>
                        {step < STEPS.length - 1 ? (
                            <button onClick={() => setStep(s => s + 1)} disabled={!canNext()}
                                className="btn-primary inline-flex items-center gap-1.5 disabled:opacity-40">{t('publicEnroll.next')} <ChevronRight className="w-4 h-4" /></button>
                        ) : (
                            <button onClick={submit} disabled={submitting}
                                className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
                                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} {t('publicEnroll.submit')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
    return <div className="flex items-center gap-2 text-indigo-700"><span>{icon}</span><h2 className="font-semibold text-gray-900">{title}</h2></div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return <label className="block"><span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>{children}</label>;
}
