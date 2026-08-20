import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import type { Center } from '../../types';

type FormState = Omit<Center, 'id' | 'organization_id' | 'created_at' | 'updated_at'>;

function emptyForm(): FormState {
    return {
        code: '',
        name: '',
        description: '',
        center_type: 'escuela',
        address: '',
        city: '',
        postal_code: '',
        contact_name: '',
        contact_email: '',
        contact_phone: '',
        capacity: undefined,
        age_min: 3,
        age_max: 16,
        opening_time: '',
        closing_time: '',
        notes: '',
        is_active: true,
        is_published: false,
    };
}

const CENTER_TYPES = [
    { value: 'escuela', label: 'Escuela' },
    { value: 'instituto', label: 'Instituto' },
    { value: 'ampa', label: 'AMPA' },
    { value: 'municipal', label: 'Equipamiento municipal' },
    { value: 'propio', label: 'Local propio de Llumya' },
];

export function CenterEditorPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { user } = useAuth();

    const centers = useDataStore((s) => s.centers);
    const addCenter = useDataStore((s) => s.addCenter);
    const updateCenter = useDataStore((s) => s.updateCenter);
    const deleteCenter = useDataStore((s) => s.deleteCenter);
    const getGroupsByCenter = useDataStore((s) => s.getGroupsByCenter);

    const isNew = !id || id === 'new';
    const existing = useMemo(() => centers.find((c) => c.id === id), [centers, id]);

    const [form, setForm] = useState<FormState>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (existing) {
            const { id: _i, organization_id: _o, created_at: _c, updated_at: _u, ...rest } = existing;
            setForm(rest);
        }
    }, [existing]);

    const groupCount = isNew ? 0 : getGroupsByCenter(id!).length;

    function set<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!user?.organization_id) {
            setError('Tu usuario no tiene organización asignada.');
            return;
        }
        if (!form.name.trim()) {
            setError('El nombre es obligatorio.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            // Postgres rechaza '' en columnas time; los normalizamos a null.
            const payload = {
                ...form,
                organization_id: user.organization_id,
                code: form.code?.trim() || null,
                opening_time: form.opening_time || null,
                closing_time: form.closing_time || null,
                capacity: form.capacity || null,
            };

            const query = isNew
                ? supabase.from('centers').insert(payload).select().single()
                : supabase.from('centers').update(payload).eq('id', id).select().single();

            const { data, error: dbError } = await query;
            if (dbError) throw dbError;

            if (isNew) addCenter(data as Center);
            else updateCenter(id!, data as Center);

            navigate(isNew ? '/centers' : `/centers/${id}`);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al guardar el centro');
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete() {
        if (groupCount > 0) return;
        if (!confirm(`¿Eliminar el centro «${form.name}»?`)) return;

        setSaving(true);
        try {
            const { error: dbError } = await supabase.from('centers').delete().eq('id', id);
            if (dbError) throw dbError;
            deleteCenter(id!);
            navigate('/app/centers');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al eliminar');
            setSaving(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
            <header className="flex items-center gap-3">
                <Link to="/app/centers" className="text-gray-400 hover:text-gray-600">
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <h1 className="text-2xl font-bold text-gray-900">
                    {isNew ? 'Nuevo centro' : form.name || 'Editar centro'}
                </h1>
            </header>

            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Datos del centro</h2>
                <div className="grid sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                        <label className="label">Nombre *</label>
                        <input
                            className="input"
                            value={form.name}
                            onChange={(e) => set('name', e.target.value)}
                            placeholder="Escola Sant Jordi"
                            required
                        />
                    </div>
                    <div>
                        <label className="label">Código</label>
                        <input
                            className="input"
                            value={form.code ?? ''}
                            onChange={(e) => set('code', e.target.value.toUpperCase())}
                            placeholder="SJ"
                        />
                    </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Tipo</label>
                        <select
                            className="input"
                            value={form.center_type ?? 'escuela'}
                            onChange={(e) => set('center_type', e.target.value)}
                        >
                            {CENTER_TYPES.map((t) => (
                                <option key={t.value} value={t.value}>
                                    {t.label}
                                </option>
                            ))}
                        </select>
                    </div>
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
                </div>
            </section>

            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Ubicación y contacto</h2>
                <div>
                    <label className="label">Dirección</label>
                    <input
                        className="input"
                        value={form.address ?? ''}
                        onChange={(e) => set('address', e.target.value)}
                    />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="label">Población</label>
                        <input
                            className="input"
                            value={form.city ?? ''}
                            onChange={(e) => set('city', e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="label">Código postal</label>
                        <input
                            className="input"
                            value={form.postal_code ?? ''}
                            onChange={(e) => set('postal_code', e.target.value)}
                        />
                    </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Persona de contacto</label>
                        <input
                            className="input"
                            value={form.contact_name ?? ''}
                            onChange={(e) => set('contact_name', e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="label">Teléfono</label>
                        <input
                            className="input"
                            value={form.contact_phone ?? ''}
                            onChange={(e) => set('contact_phone', e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="label">Email</label>
                        <input
                            type="email"
                            className="input"
                            value={form.contact_email ?? ''}
                            onChange={(e) => set('contact_email', e.target.value)}
                        />
                    </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Apertura</label>
                        <input
                            type="time"
                            className="input"
                            value={form.opening_time ?? ''}
                            onChange={(e) => set('opening_time', e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="label">Cierre</label>
                        <input
                            type="time"
                            className="input"
                            value={form.closing_time ?? ''}
                            onChange={(e) => set('closing_time', e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="label">Aforo total</label>
                        <input
                            type="number"
                            min={0}
                            className="input"
                            value={form.capacity ?? ''}
                            onChange={(e) =>
                                set('capacity', e.target.value ? Number(e.target.value) : undefined)
                            }
                        />
                    </div>
                </div>
            </section>

            <section className="card space-y-3">
                <h2 className="font-semibold text-gray-900">Estado</h2>
                <label className="flex items-center gap-3 text-sm text-gray-700 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={form.is_active}
                        onChange={(e) => set('is_active', e.target.checked)}
                    />
                    Centro activo (aparece en el alta masiva de actividades)
                </label>
                <label className="flex items-center gap-3 text-sm text-gray-700 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={form.is_published}
                        onChange={(e) => set('is_published', e.target.checked)}
                    />
                    Visible en el portal público de inscripción
                </label>
                <div>
                    <label className="label">Notas internas</label>
                    <textarea
                        className="input min-h-20"
                        value={form.notes ?? ''}
                        onChange={(e) => set('notes', e.target.value)}
                    />
                </div>
            </section>

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            <div className="flex gap-3">
                <button type="button" className="btn-secondary" onClick={() => navigate('/app/centers')}>
                    Cancelar
                </button>
                <button type="submit" className="btn-primary flex items-center gap-2" disabled={saving}>
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Guardar
                </button>
                {!isNew && (
                    <button
                        type="button"
                        className="btn-danger ml-auto flex items-center gap-2"
                        onClick={handleDelete}
                        disabled={saving || groupCount > 0}
                        title={
                            groupCount > 0
                                ? `Tiene ${groupCount} grupo(s) este curso. Retíralos antes de eliminar el centro.`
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
