import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import {
    ArrowLeft,
    Save,
    Trash2,
    Loader2,
    Building2,
    Image as ImageIcon,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import { ACTIVITY_TYPES, OFFERED_ACTIVITY_TYPES, BILLING_MODES } from '../../lib/activityTypes';
import type { Activity, ActivityType, BillingMode } from '../../types';

type FormState = Omit<Activity, 'id' | 'organization_id' | 'created_at' | 'updated_at'>;

function emptyForm(): FormState {
    return {
        code: '',
        name: '',
        short_name: '',
        description: '',
        type: 'extraescolar',
        category: '',
        age_min: 3,
        age_max: 16,
        grades: '',
        billing_mode: 'monthly',
        default_price_month: 0,
        default_price_quarter: 0,
        default_price_session: 0,
        default_price_one_off: 0,
        enrollment_fee: 0,
        default_duration_minutes: 60,
        default_sessions_per_week: 1,
        min_participants: 5,
        max_participants: 20,
        requires_materials: false,
        materials_included: true,
        materials_notes: '',
        requires_booking: false,
        requires_authorization: false,
        provider: '',
        icon: '',
        color: ACTIVITY_TYPES.extraescolar.color,
        cover_image_url: '',
        sort_order: 0,
        is_active: true,
        is_visible: true,
    };
}

/** Alta y edición de una actividad del catálogo global. */
export function ActivityEditorPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { user } = useAuth();

    const activities = useDataStore((s) => s.activities);
    const addActivity = useDataStore((s) => s.addActivity);
    const updateActivity = useDataStore((s) => s.updateActivity);
    const deleteActivity = useDataStore((s) => s.deleteActivity);
    const getGroupsByActivity = useDataStore((s) => s.getGroupsByActivity);

    const isNew = !id || id === 'new';
    const existing = useMemo(() => activities.find((a) => a.id === id), [activities, id]);

    const [form, setForm] = useState<FormState>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (existing) {
            const { id: _id, organization_id: _org, created_at: _c, updated_at: _u, ...rest } = existing;
            setForm(rest);
        }
    }, [existing]);

    /** Grupos ya desplegados: condicionan si se puede borrar la actividad. */
    const deployedGroups = isNew ? [] : getGroupsByActivity(id!);

    function set<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    /** Al cambiar de tipo se arrastra el color de marca si no se tocó a mano. */
    function handleTypeChange(type: ActivityType) {
        setForm((prev) => ({
            ...prev,
            type,
            color:
                !prev.color || Object.values(ACTIVITY_TYPES).some((m) => m.color === prev.color)
                    ? ACTIVITY_TYPES[type].color
                    : prev.color,
        }));
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!user?.organization_id) {
            setError('Tu usuario no tiene organización asignada.');
            return;
        }
        if (!form.name.trim() || !form.code.trim()) {
            setError('El nombre y el código son obligatorios.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const payload = { ...form, organization_id: user.organization_id };

            if (isNew) {
                const { data, error: dbError } = await supabase
                    .from('activities')
                    .insert(payload)
                    .select()
                    .single();
                if (dbError) throw dbError;
                addActivity(data as Activity);
                navigate('/app/activities');
            } else {
                const { data, error: dbError } = await supabase
                    .from('activities')
                    .update(payload)
                    .eq('id', id)
                    .select()
                    .single();
                if (dbError) throw dbError;
                updateActivity(id!, data as Activity);
                navigate('/app/activities');
            }
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al guardar la actividad');
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete() {
        if (deployedGroups.length > 0) return;
        if (!confirm(`¿Eliminar «${form.name}» del catálogo?`)) return;

        setSaving(true);
        try {
            const { error: dbError } = await supabase.from('activities').delete().eq('id', id);
            if (dbError) throw dbError;
            deleteActivity(id!);
            navigate('/app/activities');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al eliminar');
            setSaving(false);
        }
    }

    const priceField: Record<BillingMode, keyof FormState | null> = {
        monthly: 'default_price_month',
        quarterly: 'default_price_quarter',
        per_session: 'default_price_session',
        one_off: 'default_price_one_off',
        free: null,
    };
    const activePriceField = priceField[form.billing_mode];

    return (
        <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
            <header className="flex items-center gap-3">
                <Link to="/app/activities" className="text-gray-400 hover:text-gray-600">
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <h1 className="text-2xl font-bold text-gray-900">
                    {isNew ? 'Nueva actividad' : form.name || 'Editar actividad'}
                </h1>
            </header>

            {/* Identificación */}
            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Identificación</h2>

                <div className="grid sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                        <label className="label">Nombre *</label>
                        <input
                            className="input"
                            value={form.name}
                            onChange={(e) => set('name', e.target.value)}
                            placeholder="Robótica"
                            required
                        />
                    </div>
                    <div>
                        <label className="label">Código *</label>
                        <input
                            className="input"
                            value={form.code}
                            onChange={(e) => set('code', e.target.value.toUpperCase())}
                            placeholder="ROB"
                            required
                        />
                    </div>
                </div>

                <div>
                    <label className="label">Tipo *</label>
                    <div className="flex flex-wrap gap-2">
                        {OFFERED_ACTIVITY_TYPES.map((type) => {
                            const meta = ACTIVITY_TYPES[type];
                            const active = form.type === type;
                            return (
                                <button
                                    key={type}
                                    type="button"
                                    onClick={() => handleTypeChange(type)}
                                    className={`chip border transition-colors ${
                                        active
                                            ? 'text-white border-transparent'
                                            : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
                                    }`}
                                    style={active ? { backgroundColor: meta.color } : undefined}
                                >
                                    {!active && (
                                        <span
                                            className="w-2 h-2 rounded-full"
                                            style={{ backgroundColor: meta.color }}
                                        />
                                    )}
                                    {meta.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Categoría</label>
                        <input
                            className="input"
                            value={form.category ?? ''}
                            onChange={(e) => set('category', e.target.value)}
                            placeholder="Tecnología"
                        />
                    </div>
                    <div>
                        <label className="label">Proveedor externo</label>
                        <input
                            className="input"
                            value={form.provider ?? ''}
                            onChange={(e) => set('provider', e.target.value)}
                            placeholder="Interno"
                        />
                    </div>
                    <div>
                        <label className="label">Color</label>
                        <input
                            type="color"
                            className="input h-[42px] p-1"
                            value={form.color ?? '#3aa8a0'}
                            onChange={(e) => set('color', e.target.value)}
                        />
                    </div>
                </div>

                <div>
                    <label className="label">Descripción</label>
                    <textarea
                        className="input min-h-24"
                        value={form.description ?? ''}
                        onChange={(e) => set('description', e.target.value)}
                        placeholder="Qué hacen los niños, qué aprenden, material incluido…"
                    />
                </div>

                {/* Foto de la tarjeta en la web pública */}
                <div>
                    <label className="label">Foto de la actividad</label>
                    <div className="flex flex-col sm:flex-row gap-4">
                        <div
                            className="w-full sm:w-48 shrink-0 aspect-[16/9] rounded-lg overflow-hidden flex items-center justify-center border border-gray-200"
                            style={{ backgroundColor: (form.color ?? '#3aa8a0') + '1a' }}
                        >
                            {form.cover_image_url ? (
                                <img
                                    src={form.cover_image_url}
                                    alt=""
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                        // Aviso visible si la URL no carga, en vez
                                        // de dejar el hueco roto del navegador.
                                        e.currentTarget.style.display = 'none';
                                    }}
                                />
                            ) : (
                                <div className="text-center px-2">
                                    <ImageIcon
                                        className="w-6 h-6 mx-auto"
                                        style={{ color: form.color ?? '#3aa8a0', opacity: 0.45 }}
                                    />
                                    <span className="block text-xs mt-1 text-gray-400">
                                        Sin foto
                                    </span>
                                </div>
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <input
                                className="input"
                                value={form.cover_image_url ?? ''}
                                onChange={(e) => set('cover_image_url', e.target.value)}
                                placeholder="https://…/robotica.jpg"
                            />
                            <p className="text-xs text-gray-500 mt-1">
                                Dirección de la imagen. Proporción 16:9 y al menos 800 px de
                                ancho para que no se vea pixelada. Si se deja vacío, la tarjeta
                                muestra un marcador con el color del pilar.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Destinatarios */}
            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Destinatarios y grupo</h2>
                <div className="grid sm:grid-cols-4 gap-4">
                    <div>
                        <label className="label">Edad mínima</label>
                        <input
                            type="number"
                            min={0}
                            className="input"
                            value={form.age_min}
                            onChange={(e) => set('age_min', Number(e.target.value))}
                        />
                    </div>
                    <div>
                        <label className="label">Edad máxima</label>
                        <input
                            type="number"
                            min={0}
                            className="input"
                            value={form.age_max}
                            onChange={(e) => set('age_max', Number(e.target.value))}
                        />
                    </div>
                    <div>
                        <label className="label">Mínimo por grupo</label>
                        <input
                            type="number"
                            min={1}
                            className="input"
                            value={form.min_participants}
                            onChange={(e) => set('min_participants', Number(e.target.value))}
                        />
                    </div>
                    <div>
                        <label className="label">Máximo por grupo</label>
                        <input
                            type="number"
                            min={1}
                            className="input"
                            value={form.max_participants}
                            onChange={(e) => set('max_participants', Number(e.target.value))}
                        />
                    </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Cursos escolares</label>
                        <input
                            className="input"
                            value={form.grades ?? ''}
                            onChange={(e) => set('grades', e.target.value)}
                            placeholder="P3-P5"
                        />
                    </div>
                    <div>
                        <label className="label">Duración de la sesión (min)</label>
                        <input
                            type="number"
                            min={15}
                            step={15}
                            className="input"
                            value={form.default_duration_minutes}
                            onChange={(e) => set('default_duration_minutes', Number(e.target.value))}
                        />
                    </div>
                    <div>
                        <label className="label">Sesiones por semana</label>
                        <input
                            type="number"
                            min={1}
                            className="input"
                            value={form.default_sessions_per_week}
                            onChange={(e) => set('default_sessions_per_week', Number(e.target.value))}
                        />
                    </div>
                </div>
            </section>

            {/* Precio */}
            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Precio de referencia</h2>
                <p className="text-sm text-gray-500 -mt-2">
                    Es el precio que se propone al desplegar la actividad. Cada grupo puede
                    sobrescribirlo en su centro.
                </p>

                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Modo de cobro</label>
                        <select
                            className="input"
                            value={form.billing_mode}
                            onChange={(e) => set('billing_mode', e.target.value as BillingMode)}
                        >
                            {Object.entries(BILLING_MODES).map(([value, meta]) => (
                                <option key={value} value={value}>
                                    {meta.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    {activePriceField && (
                        <div>
                            <label className="label">
                                Importe ({BILLING_MODES[form.billing_mode].label.toLowerCase()}) €
                            </label>
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                className="input"
                                value={form[activePriceField] as number}
                                onChange={(e) =>
                                    set(activePriceField, Number(e.target.value) as never)
                                }
                            />
                        </div>
                    )}
                    <div>
                        <label className="label">Matrícula (€)</label>
                        <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="input"
                            value={form.enrollment_fee}
                            onChange={(e) => set('enrollment_fee', Number(e.target.value))}
                        />
                    </div>
                </div>
            </section>

            {/* Opciones */}
            <section className="card space-y-3">
                <h2 className="font-semibold text-gray-900">Opciones</h2>
                <Toggle
                    checked={form.requires_materials}
                    onChange={(v) => set('requires_materials', v)}
                    label="Requiere material específico"
                />
                {form.requires_materials && (
                    <>
                        <Toggle
                            checked={form.materials_included}
                            onChange={(v) => set('materials_included', v)}
                            label="El material está incluido en la cuota"
                        />
                        <input
                            className="input"
                            value={form.materials_notes ?? ''}
                            onChange={(e) => set('materials_notes', e.target.value)}
                            placeholder="Material necesario…"
                        />
                    </>
                )}
                <Toggle
                    checked={form.requires_authorization}
                    onChange={(v) => set('requires_authorization', v)}
                    label="Requiere autorización firmada de la familia"
                />
                <Toggle
                    checked={form.requires_booking}
                    onChange={(v) => set('requires_booking', v)}
                    label="Requiere reserva previa por sesión"
                />
                <Toggle
                    checked={form.is_visible}
                    onChange={(v) => set('is_visible', v)}
                    label="Visible en el portal público de inscripción"
                />
                <Toggle
                    checked={form.is_active}
                    onChange={(v) => set('is_active', v)}
                    label="Activa en el catálogo"
                />
            </section>

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {!isNew && deployedGroups.length > 0 && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 text-sm text-slate-600 flex gap-2">
                    <Building2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                        Desplegada en <strong>{new Set(deployedGroups.map((g) => g.center_id)).size}</strong>{' '}
                        centro(s) este curso, con {deployedGroups.length} grupo(s). Para eliminarla del
                        catálogo, retírala antes de todos los centros.
                    </span>
                </div>
            )}

            <div className="flex gap-3">
                <button type="button" className="btn-secondary" onClick={() => navigate('/app/activities')}>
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
                {!isNew && (
                    <button
                        type="button"
                        className="btn-danger ml-auto flex items-center gap-2"
                        onClick={handleDelete}
                        disabled={saving || deployedGroups.length > 0}
                        title={
                            deployedGroups.length > 0
                                ? 'Retírala de todos los centros antes de eliminarla'
                                : undefined
                        }
                    >
                        <Trash2 className="w-4 h-4" />
                        Eliminar
                    </button>
                )}
            </div>
        </form>
    );
}

function Toggle({
    checked,
    onChange,
    label,
}: {
    checked: boolean;
    onChange: (v: boolean) => void;
    label: string;
}) {
    return (
        <label className="flex items-center gap-3 cursor-pointer text-sm text-gray-700">
            <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
            {label}
        </label>
    );
}
