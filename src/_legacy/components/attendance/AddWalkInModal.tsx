import { useState, useMemo } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { getAge, findGroupForChild } from '../../utils/ageUtils';
import {
    X, Search, UserPlus, Loader2, AlertCircle, CheckCircle, Users,
} from 'lucide-react';
import type { Child, Enrollment, DailyAttendance } from '../../types';

interface AddWalkInModalProps {
    campId: string;
    serviceId: string;
    date: string;
    campName: string;
    existingChildIds: string[];
    onClose: () => void;
}

type Tab = 'search' | 'create';

export function AddWalkInModal({ campId, serviceId, date, campName, existingChildIds, onClose }: AddWalkInModalProps) {
    const { children, enrollments, groups, addChild, addEnrollment, addAttendance } = useDataStore();

    const [tab, setTab] = useState<Tab>('search');
    const [query, setQuery] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // New child form
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [birthDate, setBirthDate] = useState('');
    const [groupId, setGroupId] = useState('');

    const campGroups = useMemo(() => groups.filter(g => g.camp_id === campId), [groups, campId]);
    const excluded = useMemo(() => new Set(existingChildIds), [existingChildIds]);

    // Search results: children of the org not already in today's list
    const results = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (q.length < 2) return [];
        return children
            .filter(c => !excluded.has(c.id))
            .filter(c => `${c.first_name} ${c.last_name}`.toLowerCase().includes(q))
            .slice(0, 15);
    }, [children, excluded, query]);

    // Auto-suggest group from birth date for the new-child form
    const suggestedGroupId = useMemo(() => {
        if (!birthDate || campGroups.length === 0) return '';
        const g = findGroupForChild({ birth_date: birthDate } as Child, campGroups);
        return g?.id ?? '';
    }, [birthDate, campGroups]);

    const applyResult = (res: { child: Child; enrollment: Enrollment; attendance: DailyAttendance }) => {
        const state = useDataStore.getState();
        if (!state.children.some(c => c.id === res.child.id)) addChild(res.child);
        if (!state.enrollments.some(e => e.id === res.enrollment.id)) addEnrollment(res.enrollment);
        if (!state.attendance.some(a => a.id === res.attendance.id)) addAttendance(res.attendance);
    };

    const handleAddExisting = async (childId: string, suggestGroup: Child) => {
        setSaving(true);
        setError('');
        try {
            const autoGroup = campGroups.length > 0 ? findGroupForChild(suggestGroup, campGroups) : null;
            const { data, error: err } = await supabase.rpc('register_walkin', {
                p_camp_id: campId,
                p_service_id: serviceId,
                p_date: date,
                p_child_id: childId,
                p_group_id: autoGroup?.id ?? null,
            });
            if (err) throw new Error(err.message);
            applyResult(data as { child: Child; enrollment: Enrollment; attendance: DailyAttendance });
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al añadir el niño');
            setSaving(false);
        }
    };

    const handleCreate = async () => {
        if (!firstName.trim()) { setError('El nombre es obligatorio.'); return; }
        setSaving(true);
        setError('');
        try {
            const { data, error: err } = await supabase.rpc('register_walkin', {
                p_camp_id: campId,
                p_service_id: serviceId,
                p_date: date,
                p_first_name: firstName.trim(),
                p_last_name: lastName.trim(),
                p_birth_date: birthDate || null,
                p_group_id: (groupId || suggestedGroupId) || null,
            });
            if (err) throw new Error(err.message);
            applyResult(data as { child: Child; enrollment: Enrollment; attendance: DailyAttendance });
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al crear el niño');
            setSaving(false);
        }
    };

    // Possible duplicate warning in create mode
    const possibleDup = useMemo(() => {
        if (!firstName.trim() || !lastName.trim()) return null;
        const full = `${firstName.trim()} ${lastName.trim()}`.toLowerCase();
        return children.find(c => `${c.first_name} ${c.last_name}`.toLowerCase() === full) ?? null;
    }, [children, firstName, lastName]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div className="bg-white rounded-xl shadow-xl max-w-md w-full max-h-[85vh] flex flex-col animate-fadeIn" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between p-5 border-b border-gray-100">
                    <div>
                        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                            <UserPlus className="w-5 h-5 text-blue-600" />
                            Añadir niño
                        </h2>
                        <p className="text-xs text-gray-500 mt-0.5">{campName} · sin contrato (alta para hoy)</p>
                    </div>
                    <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Tabs */}
                <div className="flex gap-1 p-2 border-b border-gray-100">
                    <button
                        onClick={() => { setTab('search'); setError(''); }}
                        className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'search' ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:bg-gray-50'}`}
                    >
                        Buscar existente
                    </button>
                    <button
                        onClick={() => { setTab('create'); setError(''); }}
                        className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'create' ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:bg-gray-50'}`}
                    >
                        Crear nuevo
                    </button>
                </div>

                {error && (
                    <div className="mx-5 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Search tab */}
                {tab === 'search' && (
                    <div className="p-5 flex flex-col min-h-0">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                autoFocus
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                className="input pl-10"
                                placeholder="Nombre o apellido..."
                            />
                        </div>
                        <div className="mt-3 overflow-y-auto divide-y divide-gray-50">
                            {query.trim().length < 2 ? (
                                <p className="text-sm text-gray-400 text-center py-6">Escribe al menos 2 letras para buscar.</p>
                            ) : results.length === 0 ? (
                                <div className="text-center py-6">
                                    <p className="text-sm text-gray-500 mb-3">No se encontró ningún niño.</p>
                                    <button onClick={() => { setTab('create'); setError(''); }} className="btn-secondary text-sm inline-flex items-center gap-2">
                                        <UserPlus className="w-4 h-4" /> Crear nuevo niño
                                    </button>
                                </div>
                            ) : (
                                results.map(c => {
                                    const age = c.birth_date ? getAge(c.birth_date) : null;
                                    const enrolled = enrollments.some(e => e.child_id === c.id && e.camp_id === campId && e.status !== 'cancelled');
                                    return (
                                        <button
                                            key={c.id}
                                            disabled={saving}
                                            onClick={() => handleAddExisting(c.id, c)}
                                            className="w-full flex items-center gap-3 py-2.5 px-1 hover:bg-gray-50 text-left disabled:opacity-50"
                                        >
                                            <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center text-sm font-bold text-blue-600 flex-shrink-0">
                                                {c.first_name?.charAt(0)}{c.last_name?.charAt(0)}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-medium text-gray-900 truncate">{c.first_name} {c.last_name}</p>
                                                <p className="text-xs text-gray-400">
                                                    {age != null ? `${age} años` : 'Edad desconocida'}
                                                    {enrolled ? ' · ya inscrito en este centro' : ''}
                                                </p>
                                            </div>
                                            <UserPlus className="w-4 h-4 text-blue-500 flex-shrink-0" />
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}

                {/* Create tab */}
                {tab === 'create' && (
                    <div className="p-5 space-y-4 overflow-y-auto">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                                <input autoFocus value={firstName} onChange={e => setFirstName(e.target.value)} className="input" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Apellidos</label>
                                <input value={lastName} onChange={e => setLastName(e.target.value)} className="input" />
                            </div>
                        </div>

                        {possibleDup && (
                            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                Ya existe un niño con ese nombre. ¿Quizá quieras buscarlo en "Buscar existente"?
                            </div>
                        )}

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de nacimiento</label>
                            <input type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} className="input" />
                        </div>

                        {campGroups.length > 0 && (
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                                    <Users className="w-4 h-4" /> Grupo
                                </label>
                                <select value={groupId || suggestedGroupId} onChange={e => setGroupId(e.target.value)} className="input">
                                    <option value="">Sin grupo</option>
                                    {campGroups.map(g => (
                                        <option key={g.id} value={g.id}>
                                            {g.name}{g.age_min != null && g.age_max != null ? ` (${g.age_min}–${g.age_max} años)` : ''}
                                        </option>
                                    ))}
                                </select>
                                {suggestedGroupId && !groupId && (
                                    <p className="text-xs text-blue-600 mt-1">Grupo sugerido automáticamente por edad.</p>
                                )}
                            </div>
                        )}

                        <div className="flex justify-end gap-3 pt-1">
                            <button onClick={onClose} className="btn-secondary" disabled={saving}>Cancelar</button>
                            <button onClick={handleCreate} disabled={saving || !firstName.trim()} className="btn-primary inline-flex items-center gap-2">
                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                                {saving ? 'Creando...' : 'Crear y añadir'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
