import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import type { Child } from '../../types';

type FormState = Omit<Child, 'id' | 'organization_id' | 'created_at' | 'updated_at' | 'full_name' | 'age'>;

function emptyForm(): FormState {
    return {
        center_id: undefined,
        first_name: '',
        last_name: '',
        birth_date: '',
        gender: '',
        dni: '',
        health_card_number: '',
        school: '',
        grade: '',
        classroom: '',
        tshirt_size: '',
        special_needs: '',
        notes: '',
        internal_notes: '',
        is_active: true,
    };
}

export function ChildEditorPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { user } = useAuth();

    const children = useDataStore((s) => s.children);
    const centers = useDataStore((s) => s.centers);
    const addChild = useDataStore((s) => s.addChild);
    const updateChild = useDataStore((s) => s.updateChild);

    const isNew = !id || id === 'new';
    const existing = useMemo(() => children.find((c) => c.id === id), [children, id]);

    const [form, setForm] = useState<FormState>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (existing) {
            const {
                id: _i,
                organization_id: _o,
                created_at: _c,
                updated_at: _u,
                full_name: _f,
                age: _a,
                ...rest
            } = existing;
            setForm(rest);
        }
    }, [existing]);

    function set<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!user?.organization_id) {
            setError('Tu usuario no tiene organización asignada.');
            return;
        }
        if (!form.first_name.trim() || !form.last_name.trim() || !form.birth_date) {
            setError('Nombre, apellidos y fecha de nacimiento son obligatorios.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const payload = {
                ...form,
                organization_id: user.organization_id,
                center_id: form.center_id || null,
            };

            const query = isNew
                ? supabase.from('children').insert(payload).select().single()
                : supabase.from('children').update(payload).eq('id', id).select().single();

            const { data, error: dbError } = await query;
            if (dbError) throw dbError;

            const saved = data as Child;
            if (isNew) addChild(saved);
            else updateChild(id!, saved);

            navigate(`/app/children/${saved.id}`);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al guardar');
        } finally {
            setSaving(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
            <header className="flex items-center gap-3">
                <Link to="/app/children" className="text-gray-400 hover:text-gray-600">
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <h1 className="text-2xl font-bold text-gray-900">
                    {isNew ? 'Nuevo niño' : `${form.first_name} ${form.last_name}`.trim() || 'Editar'}
                </h1>
            </header>

            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Datos personales</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="label">Nombre *</label>
                        <input
                            className="input"
                            value={form.first_name}
                            onChange={(e) => set('first_name', e.target.value)}
                            required
                        />
                    </div>
                    <div>
                        <label className="label">Apellidos *</label>
                        <input
                            className="input"
                            value={form.last_name}
                            onChange={(e) => set('last_name', e.target.value)}
                            required
                        />
                    </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                        <label className="label">Fecha de nacimiento *</label>
                        <input
                            type="date"
                            className="input"
                            value={form.birth_date}
                            onChange={(e) => set('birth_date', e.target.value)}
                            required
                        />
                    </div>
                    <div>
                        <label className="label">Género</label>
                        <select
                            className="input"
                            value={form.gender ?? ''}
                            onChange={(e) => set('gender', e.target.value)}
                        >
                            <option value="">—</option>
                            <option value="F">Niña</option>
                            <option value="M">Niño</option>
                            <option value="X">Otro</option>
                        </select>
                    </div>
                    <div>
                        <label className="label">Talla de camiseta</label>
                        <input
                            className="input"
                            value={form.tshirt_size ?? ''}
                            onChange={(e) => set('tshirt_size', e.target.value)}
                        />
                    </div>
                </div>
            </section>

            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Centro y escolaridad</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="label">Centro de Llumya</label>
                        <select
                            className="input"
                            value={form.center_id ?? ''}
                            onChange={(e) => set('center_id', e.target.value || undefined)}
                        >
                            <option value="">— Sin asignar —</option>
                            {centers
                                .filter((c) => c.is_active)
                                .map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                            Determina qué actividades se le ofrecen por defecto.
                        </p>
                    </div>
                    <div>
                        <label className="label">Escuela (si es distinta)</label>
                        <input
                            className="input"
                            value={form.school ?? ''}
                            onChange={(e) => set('school', e.target.value)}
                        />
                    </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="label">Curso escolar</label>
                        <input
                            className="input"
                            value={form.grade ?? ''}
                            onChange={(e) => set('grade', e.target.value)}
                            placeholder="3r de Primària"
                        />
                    </div>
                    <div>
                        <label className="label">Clase</label>
                        <input
                            className="input"
                            value={form.classroom ?? ''}
                            onChange={(e) => set('classroom', e.target.value)}
                            placeholder="A"
                        />
                    </div>
                </div>
            </section>

            <section className="card space-y-4">
                <h2 className="font-semibold text-gray-900">Otros</h2>
                <div>
                    <label className="label">Necesidades especiales</label>
                    <textarea
                        className="input min-h-20"
                        value={form.special_needs ?? ''}
                        onChange={(e) => set('special_needs', e.target.value)}
                    />
                </div>
                <div>
                    <label className="label">Notas internas</label>
                    <textarea
                        className="input min-h-20"
                        value={form.internal_notes ?? ''}
                        onChange={(e) => set('internal_notes', e.target.value)}
                    />
                </div>
                <label className="flex items-center gap-3 text-sm text-gray-700 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={form.is_active}
                        onChange={(e) => set('is_active', e.target.checked)}
                    />
                    Alta activa
                </label>
            </section>

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            <div className="flex gap-3">
                <button type="button" className="btn-secondary" onClick={() => navigate('/app/children')}>
                    Cancelar
                </button>
                <button type="submit" className="btn-primary flex items-center gap-2" disabled={saving}>
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Guardar
                </button>
            </div>
        </form>
    );
}
