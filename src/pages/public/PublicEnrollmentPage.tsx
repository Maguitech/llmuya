import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import heroImg from '../../assets/brand/llumya-hero.jpeg';
import {
    ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import type { PublicOffering } from '../../types/public';

interface FormState {
    parent_first_name: string;
    parent_last_name: string;
    parent_email: string;
    parent_phone: string;
    parent_dni: string;
    parent_relationship: string;
    address: string;
    city: string;
    postal_code: string;
    iban: string;
    child_first_name: string;
    child_last_name: string;
    child_birth_date: string;
    child_grade: string;
    allergies_details: string;
    medications_details: string;
    medical_conditions_details: string;
    health_notes: string;
    vaccinations_complete: boolean;
    authorization_photos: boolean;
    authorization_outings: boolean;
    authorization_medical: boolean;
    authorization_rrss: boolean;
    authorization_leave_alone: boolean;
    parent_notes: string;
    how_did_you_hear: string;
}

const EMPTY: FormState = {
    parent_first_name: '',
    parent_last_name: '',
    parent_email: '',
    parent_phone: '',
    parent_dni: '',
    parent_relationship: 'mare',
    address: '',
    city: '',
    postal_code: '',
    iban: '',
    child_first_name: '',
    child_last_name: '',
    child_birth_date: '',
    child_grade: '',
    allergies_details: '',
    medications_details: '',
    medical_conditions_details: '',
    health_notes: '',
    vaccinations_complete: true,
    authorization_photos: false,
    authorization_outings: false,
    authorization_medical: false,
    authorization_rrss: false,
    authorization_leave_alone: false,
    parent_notes: '',
    how_did_you_hear: '',
};

/** Valida el formato de un IBAN español (24 caracteres) sin dígito de control. */
function looksLikeIban(value: string): boolean {
    const clean = value.replace(/\s+/g, '').toUpperCase();
    return /^ES\d{22}$/.test(clean);
}

/**
 * Formulario público de inscripción. Escribe una fila en
 * `enrollment_requests` con status 'submitted'; la política RLS de `anon`
 * solo permite ese estado. El alta real la hace el equipo desde el admin.
 */
export function PublicEnrollmentPage() {
    const [params] = useSearchParams();
    const preselected = params.get('grup');

    const [offering, setOffering] = useState<PublicOffering[]>([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState<FormState>(EMPTY);
    const [centerId, setCenterId] = useState<string>('');
    const [groups, setGroups] = useState<Set<string>>(
        () => new Set(preselected ? [preselected] : [])
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const { data } = await supabase
                .from('public_offering')
                .select('*')
                .order('activity_name');
            if (cancelled) return;
            const rows = (data ?? []) as PublicOffering[];
            setOffering(rows);
            // Si venimos desde una tarjeta concreta, fijamos su centro.
            if (preselected) {
                const match = rows.find((r) => r.group_id === preselected);
                if (match) setCenterId(match.center_id);
            }
            setLoading(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [preselected]);

    const centers = useMemo(() => {
        const map = new Map<string, { id: string; name: string; city: string | null }>();
        for (const o of offering) {
            map.set(o.center_id, { id: o.center_id, name: o.center_name, city: o.center_city });
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }, [offering]);

    const centerGroups = useMemo(
        () => offering.filter((o) => o.center_id === centerId),
        [offering, centerId]
    );

    const monthlyTotal = useMemo(
        () =>
            offering
                .filter((o) => groups.has(o.group_id) && o.billing_mode === 'monthly')
                .reduce((sum, o) => sum + (o.price_month ?? 0), 0),
        [offering, groups]
    );

    function set<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    /** Al cambiar de centro se limpian los grupos: son de otro centro. */
    function handleCenterChange(id: string) {
        setCenterId(id);
        setGroups(new Set());
    }

    function toggleGroup(id: string) {
        setGroups((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        if (groups.size === 0) {
            setError('Selecciona almenys una activitat.');
            return;
        }
        if (form.iban && !looksLikeIban(form.iban)) {
            setError("L'IBAN no té el format correcte (ES seguit de 22 xifres).");
            return;
        }

        setSaving(true);
        try {
            const courseId = offering.find((o) => groups.has(o.group_id))?.course_id;

            // organization_id no se envía: lo deriva un trigger en el servidor
            // a partir del centro, para no exponerlo al formulario anónimo.
            const { error: dbError } = await supabase.from('enrollment_requests').insert({
                ...form,
                iban: form.iban ? form.iban.replace(/\s+/g, '').toUpperCase() : null,
                center_id: centerId || null,
                course_id: courseId ?? null,
                requested_group_ids: [...groups],
                status: 'submitted',
                submitted_at: new Date().toISOString(),
                submission_step: 3,
            });
            if (dbError) throw dbError;
            setDone(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : "No s'ha pogut enviar la sol·licitud. Torna-ho a provar."
            );
        } finally {
            setSaving(false);
        }
    }

    if (done) {
        return (
            <Shell>
                <div className="bg-white rounded-2xl p-10 text-center shadow-sm">
                    <div
                        className="w-14 h-14 rounded-full mx-auto mb-5 flex items-center justify-center"
                        style={{ backgroundColor: 'var(--llumya-green)' }}
                    >
                        <Check className="w-7 h-7 text-white" />
                    </div>
                    <h1 className="text-xl font-bold mb-2" style={{ color: 'var(--llumya-navy)' }}>
                        Sol·licitud enviada
                    </h1>
                    <p className="text-gray-600 max-w-md mx-auto leading-relaxed">
                        Hem rebut la inscripció de <strong>{form.child_first_name}</strong>. L'equip
                        de Llumya la revisarà i us escriurà a{' '}
                        <strong>{form.parent_email}</strong> per confirmar la plaça.
                    </p>
                    <Link to="/" className="btn-secondary inline-flex mt-6">
                        Tornar a l'inici
                    </Link>
                </div>
            </Shell>
        );
    }

    return (
        <Shell>
            <Link
                to="/"
                className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-6"
            >
                <ArrowLeft className="w-4 h-4" />
                Tornar
            </Link>

            <form onSubmit={handleSubmit} className="space-y-5">
                {/* ── Activitats ─────────────────────────────────────────── */}
                <Section title="1. Activitats">
                    {loading ? (
                        <div className="flex justify-center py-8 text-gray-400">
                            <Loader2 className="w-5 h-5 animate-spin" />
                        </div>
                    ) : (
                        <>
                            <div>
                                <label className="label">Centre *</label>
                                <select
                                    className="input"
                                    value={centerId}
                                    onChange={(e) => handleCenterChange(e.target.value)}
                                    required
                                >
                                    <option value="">— Tria un centre —</option>
                                    {centers.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                            {c.city ? ` · ${c.city}` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {centerId && (
                                <div className="rounded-lg border border-gray-200 divide-y mt-4">
                                    {centerGroups.map((o) => {
                                        const meta = ACTIVITY_TYPES[o.activity_type];
                                        const full =
                                            o.max_capacity != null &&
                                            o.current_enrollment >= o.max_capacity;
                                        return (
                                            <label
                                                key={o.group_id}
                                                className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer"
                                            >
                                                <input
                                                    type="checkbox"
                                                    className="mt-1"
                                                    checked={groups.has(o.group_id)}
                                                    onChange={() => toggleGroup(o.group_id)}
                                                />
                                                <span
                                                    className="w-1 self-stretch rounded-full shrink-0"
                                                    style={{ backgroundColor: o.color ?? meta.color }}
                                                />
                                                <span className="flex-1 min-w-0">
                                                    <span className="flex flex-wrap items-center gap-2">
                                                        <span className="font-medium text-gray-900">
                                                            {o.activity_name}
                                                        </span>
                                                        {full && (
                                                            <span className="chip bg-amber-50 text-amber-700">
                                                                Llista d'espera
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="block text-sm text-gray-500 mt-0.5">
                                                        {formatWeekdays(o.weekdays)}{' '}
                                                        {formatTimeRange(o.time_start, o.time_end)}
                                                        {o.age_min != null &&
                                                            ` · ${o.age_min}-${o.age_max} anys`}
                                                    </span>
                                                </span>
                                                <span className="font-medium text-gray-900 text-sm shrink-0 whitespace-nowrap">
                                                    {formatPrice(o.price_month, o.billing_mode)}
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}

                            {monthlyTotal > 0 && (
                                <p
                                    className="text-sm mt-4 font-medium"
                                    style={{ color: 'var(--llumya-navy)' }}
                                >
                                    Quota mensual total: {formatPrice(monthlyTotal, 'monthly')}
                                </p>
                            )}
                        </>
                    )}
                </Section>

                {/* ── Infant ─────────────────────────────────────────────── */}
                <Section title="2. Dades de l'infant">
                    <Grid>
                        <Field label="Nom *">
                            <input
                                className="input"
                                value={form.child_first_name}
                                onChange={(e) => set('child_first_name', e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Cognoms *">
                            <input
                                className="input"
                                value={form.child_last_name}
                                onChange={(e) => set('child_last_name', e.target.value)}
                                required
                            />
                        </Field>
                    </Grid>
                    <Grid>
                        <Field label="Data de naixement *">
                            <input
                                type="date"
                                className="input"
                                value={form.child_birth_date}
                                onChange={(e) => set('child_birth_date', e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Curs escolar">
                            <input
                                className="input"
                                value={form.child_grade}
                                onChange={(e) => set('child_grade', e.target.value)}
                                placeholder="3r de Primària"
                            />
                        </Field>
                    </Grid>
                </Section>

                {/* ── Família ────────────────────────────────────────────── */}
                <Section title="3. Dades de contacte">
                    <Grid>
                        <Field label="Nom *">
                            <input
                                className="input"
                                value={form.parent_first_name}
                                onChange={(e) => set('parent_first_name', e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Cognoms *">
                            <input
                                className="input"
                                value={form.parent_last_name}
                                onChange={(e) => set('parent_last_name', e.target.value)}
                                required
                            />
                        </Field>
                    </Grid>
                    <Grid cols={3}>
                        <Field label="Relació *">
                            <select
                                className="input"
                                value={form.parent_relationship}
                                onChange={(e) => set('parent_relationship', e.target.value)}
                                required
                            >
                                <option value="mare">Mare</option>
                                <option value="pare">Pare</option>
                                <option value="tutor">Tutor/a legal</option>
                                <option value="altre">Altre</option>
                            </select>
                        </Field>
                        <Field label="Correu electrònic *">
                            <input
                                type="email"
                                className="input"
                                value={form.parent_email}
                                onChange={(e) => set('parent_email', e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Telèfon *">
                            <input
                                type="tel"
                                className="input"
                                value={form.parent_phone}
                                onChange={(e) => set('parent_phone', e.target.value)}
                                required
                            />
                        </Field>
                    </Grid>
                    <Grid cols={3}>
                        <Field label="DNI/NIE *">
                            <input
                                className="input"
                                value={form.parent_dni}
                                onChange={(e) => set('parent_dni', e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Població *">
                            <input
                                className="input"
                                value={form.city}
                                onChange={(e) => set('city', e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Codi postal *">
                            <input
                                className="input"
                                value={form.postal_code}
                                onChange={(e) => set('postal_code', e.target.value)}
                                required
                            />
                        </Field>
                    </Grid>
                    <Field label="Adreça (opcional)">
                        <input
                            className="input"
                            value={form.address}
                            onChange={(e) => set('address', e.target.value)}
                        />
                    </Field>
                </Section>

                {/* ── Domiciliació ───────────────────────────────────────── */}
                <Section title="4. Domiciliació bancària">
                    <p className="text-sm text-gray-500 -mt-2 mb-3 flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-gray-400" />
                        La quota es cobra per rebut domiciliat a principi de cada mes. No es cobra
                        res en el moment d'inscriure's.
                    </p>
                    <Field label="IBAN">
                        <input
                            className="input font-mono"
                            value={form.iban}
                            onChange={(e) => set('iban', e.target.value)}
                            placeholder="ES00 0000 0000 0000 0000 0000"
                        />
                    </Field>
                </Section>

                {/* ── Salut ──────────────────────────────────────────────── */}
                <Section title="5. Salut">
                    <Field label="Al·lèrgies o intoleràncies">
                        <input
                            className="input"
                            value={form.allergies_details}
                            onChange={(e) => set('allergies_details', e.target.value)}
                            placeholder="Cap"
                        />
                    </Field>
                    <Grid>
                        <Field label="Medicació habitual">
                            <input
                                className="input"
                                value={form.medications_details}
                                onChange={(e) => set('medications_details', e.target.value)}
                            />
                        </Field>
                        <Field label="Altres condicions mèdiques">
                            <input
                                className="input"
                                value={form.medical_conditions_details}
                                onChange={(e) =>
                                    set('medical_conditions_details', e.target.value)
                                }
                            />
                        </Field>
                    </Grid>
                    <Check2
                        checked={form.vaccinations_complete}
                        onChange={(v) => set('vaccinations_complete', v)}
                        label="Té el calendari de vacunes al dia"
                    />
                </Section>

                {/* ── Autoritzacions ─────────────────────────────────────── */}
                <Section title="6. Autoritzacions">
                    <Check2
                        checked={form.authorization_photos}
                        onChange={(v) => set('authorization_photos', v)}
                        label="Autoritzo que es facin fotografies durant l'activitat"
                    />
                    <Check2
                        checked={form.authorization_rrss}
                        onChange={(v) => set('authorization_rrss', v)}
                        label="Autoritzo la publicació d'imatges a les xarxes de Llumya"
                    />
                    <Check2
                        checked={form.authorization_outings}
                        onChange={(v) => set('authorization_outings', v)}
                        label="Autoritzo les sortides fora del centre"
                    />
                    <Check2
                        checked={form.authorization_medical}
                        onChange={(v) => set('authorization_medical', v)}
                        label="Autoritzo l'atenció mèdica d'urgència si cal"
                    />
                    <Check2
                        checked={form.authorization_leave_alone}
                        onChange={(v) => set('authorization_leave_alone', v)}
                        label="Autoritzo que marxi sol/a en acabar l'activitat"
                    />
                    <Field label="Observacions">
                        <textarea
                            className="input min-h-20"
                            value={form.parent_notes}
                            onChange={(e) => set('parent_notes', e.target.value)}
                        />
                    </Field>
                </Section>

                {error && (
                    <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                        {error}
                    </div>
                )}

                <button
                    type="submit"
                    className="btn-primary w-full text-base py-3"
                    disabled={saving}
                >
                    {saving ? (
                        <span className="flex items-center justify-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Enviant…
                        </span>
                    ) : (
                        'Enviar sol·licitud'
                    )}
                </button>
                <p className="text-xs text-gray-500 text-center">
                    En enviar aquest formulari acceptes que Llumya tracti aquestes dades per
                    gestionar la inscripció.
                </p>
            </form>
        </Shell>
    );
}

// ─── Piezas de presentación ──────────────────────────────────────────────────

function Shell({ children }: { children: React.ReactNode }) {
    return (
        <div
            className="min-h-screen py-6 sm:py-10 px-4"
            style={{ backgroundColor: 'var(--llumya-cream)' }}
        >
            <div className="max-w-2xl mx-auto">
                <img
                    src={heroImg}
                    alt="Llumya"
                    className="w-full max-w-xs sm:max-w-md mx-auto mb-6 sm:mb-8"
                />
                {children}
            </div>
        </div>
    );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="bg-white rounded-xl p-4 sm:p-6 shadow-sm space-y-4">
            <h2 className="font-semibold" style={{ color: 'var(--llumya-navy)' }}>
                {title}
            </h2>
            {children}
        </section>
    );
}

function Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 }) {
    return (
        <div className={`grid gap-4 ${cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {children}
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <label className="label">{label}</label>
            {children}
        </div>
    );
}

function Check2({
    checked,
    onChange,
    label,
}: {
    checked: boolean;
    onChange: (v: boolean) => void;
    label: string;
}) {
    return (
        <label className="flex items-start gap-3 text-sm text-gray-700 cursor-pointer">
            <input
                type="checkbox"
                className="mt-0.5"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
            />
            {label}
        </label>
    );
}
