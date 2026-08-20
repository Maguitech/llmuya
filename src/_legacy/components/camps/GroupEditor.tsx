import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { confirmDialog, toast } from '../../components/ui/feedback';
import {
    Plus, Edit, Trash2, X, Save, Loader2, AlertCircle, Users, ArrowRightLeft
} from 'lucide-react';
import type { Group } from '../../types';

// ─── Modal: lista de niños del grupo con opción de cambiar ───────────────────

interface GroupChildrenModalProps {
    group: Group;
    campId: string;
    onClose: () => void;
}

function GroupChildrenModal({ group, campId, onClose }: GroupChildrenModalProps) {
    const { t } = useTranslation();
    const { enrollments, children, groups, updateEnrollment } = useDataStore();
    const [saving, setSaving] = useState<string | null>(null);

    const campGroups = useMemo(
        () => groups.filter(g => g.camp_id === campId).sort((a, b) => (a.age_min ?? 0) - (b.age_min ?? 0)),
        [groups, campId]
    );

    const groupEnrollments = useMemo(
        () => enrollments.filter(e => e.group_id === group.id && e.camp_id === campId && e.status !== 'cancelled'),
        [enrollments, group.id, campId]
    );

    const getChild = (childId: string) => children.find(c => c.id === childId);

    const handleChangeGroup = async (enrollmentId: string, newGroupId: string) => {
        setSaving(enrollmentId);
        const { error } = await supabase
            .from('enrollments')
            .update({ group_id: newGroupId || null })
            .eq('id', enrollmentId);
        if (!error) {
            updateEnrollment(enrollmentId, { group_id: newGroupId || undefined });
        }
        setSaving(null);
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col animate-fadeIn" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
                    <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: group.color ?? '#6366f1' }} />
                    <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-gray-900">{group.name}</h3>
                        <p className="text-xs text-gray-500">
                            {groupEnrollments.length} {groupEnrollments.length !== 1 ? t('groups.children_plural') : t('groups.child_singular')}
                            {group.age_min != null && group.age_max != null && ` · ${group.age_min}–${group.age_max} ${t('common.years')}`}
                        </p>
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* List */}
                <div className="overflow-y-auto flex-1">
                    {groupEnrollments.length === 0 ? (
                        <div className="py-12 text-center text-gray-400">
                            <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                            <p className="text-sm">{t('groups.no_children')}</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-gray-50">
                            {groupEnrollments.map(enrollment => {
                                const child = getChild(enrollment.child_id);
                                if (!child) return null;
                                const isSaving = saving === enrollment.id;

                                const age = child.birth_date
                                    ? Math.floor((Date.now() - new Date(child.birth_date).getTime()) / (365.25 * 24 * 3600 * 1000))
                                    : null;

                                return (
                                    <div key={enrollment.id} className="flex items-center gap-3 px-5 py-3">
                                        {/* Avatar */}
                                        <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 text-sm font-bold text-blue-600">
                                            {child.first_name.charAt(0)}{child.last_name.charAt(0)}
                                        </div>

                                        {/* Name + age */}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-gray-900 truncate">
                                                {child.first_name} {child.last_name}
                                            </p>
                                            <p className="text-xs text-gray-400">
                                                {age !== null ? `${age} ${t('common.years')}` : child.grade ?? ''}
                                            </p>
                                        </div>

                                        {/* Group selector */}
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            {isSaving
                                                ? <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                                                : <ArrowRightLeft className="w-3.5 h-3.5 text-gray-300" />
                                            }
                                            <select
                                                value={enrollment.group_id ?? ''}
                                                onChange={e => handleChangeGroup(enrollment.id, e.target.value)}
                                                disabled={isSaving}
                                                className="input py-1 text-sm w-32 disabled:opacity-50"
                                            >
                                                <option value="">{t('groups.no_group')}</option>
                                                {campGroups.map(g => (
                                                    <option key={g.id} value={g.id}>{g.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="px-5 py-3 border-t border-gray-100 text-xs text-gray-400 text-center">
                    {t('groups.autosave_hint')}
                </div>
            </div>
        </div>
    );
}

const PRESET_COLORS = [
    '#6366f1', '#3b82f6', '#22c55e', '#f59e0b',
    '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899',
    '#f97316', '#14b8a6',
];

interface GroupModalProps {
    campId: string;
    group?: Group;
    onClose: () => void;
}

function GroupModal({ campId, group, onClose }: GroupModalProps) {
    const { t } = useTranslation();
    const { addGroup, updateGroup } = useDataStore();
    const isNew = !group;

    const [form, setForm] = useState({
        name: group?.name ?? '',
        description: group?.description ?? '',
        color: group?.color ?? PRESET_COLORS[0],
        age_min: group?.age_min ?? '' as number | '',
        age_max: group?.age_max ?? '' as number | '',
        max_capacity: group?.max_capacity ?? '' as number | '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        setForm(prev => ({
            ...prev,
            [name]: type === 'number' ? (value === '' ? '' : Number(value)) : value,
        }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim()) { setError(t('groups.error_name_required')); return; }
        if (form.age_min !== '' && form.age_max !== '' && Number(form.age_min) > Number(form.age_max)) {
            setError(t('groups.error_age_range')); return;
        }

        setError('');
        setIsSaving(true);

        const payload = {
            camp_id: campId,
            name: form.name.trim(),
            description: form.description.trim() || undefined,
            color: form.color,
            age_min: form.age_min === '' ? null : Number(form.age_min),
            age_max: form.age_max === '' ? null : Number(form.age_max),
            max_capacity: form.max_capacity === '' ? null : Number(form.max_capacity),
        };

        const storePayload = {
            ...payload,
            age_min: payload.age_min ?? undefined,
            age_max: payload.age_max ?? undefined,
            max_capacity: payload.max_capacity ?? undefined,
        };

        try {
            if (isNew) {
                const { data, error: err } = await supabase
                    .from('groups').insert({ ...payload, current_enrollment: 0 }).select().single();
                if (err) throw new Error(err.message);
                addGroup(data);
            } else {
                const { error: err } = await supabase
                    .from('groups').update(payload).eq('id', group.id);
                if (err) throw new Error(err.message);
                updateGroup(group.id, storePayload);
            }
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : t('common.generic_save_error'));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 animate-fadeIn" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-5">
                    <h3 className="text-lg font-semibold text-gray-900">
                        {isNew ? t('groups.title_new') : t('groups.title_edit')}
                    </h3>
                    <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="label">{t('groups.name_label')}</label>
                        <input name="name" value={form.name} onChange={handleChange}
                            className="input" placeholder={t('groups.name_placeholder')} required />
                    </div>

                    <div>
                        <label className="label">{t('groups.color_label')}</label>
                        <div className="flex gap-2 flex-wrap mt-1">
                            {PRESET_COLORS.map(c => (
                                <button key={c} type="button"
                                    onClick={() => setForm(prev => ({ ...prev, color: c }))}
                                    className={`w-7 h-7 rounded-full transition-transform ${form.color === c ? 'scale-125 ring-2 ring-offset-2 ring-gray-400' : 'hover:scale-110'}`}
                                    style={{ backgroundColor: c }}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="label">{t('groups.min_age')}</label>
                            <input name="age_min" type="number" min="0" max="99"
                                value={form.age_min} onChange={handleChange}
                                className="input" placeholder={t('groups.min_age_placeholder')} />
                        </div>
                        <div>
                            <label className="label">{t('groups.max_age')}</label>
                            <input name="age_max" type="number" min="0" max="99"
                                value={form.age_max} onChange={handleChange}
                                className="input" placeholder={t('groups.max_age_placeholder')} />
                        </div>
                    </div>

                    <div>
                        <label className="label">{t('groups.capacity')} <span className="text-gray-400">({t('common.optional')})</span></label>
                        <input name="max_capacity" type="number" min="1"
                            value={form.max_capacity} onChange={handleChange}
                            className="input" placeholder={t('groups.capacity_placeholder')} />
                    </div>

                    <div>
                        <label className="label">{t('groups.description')} <span className="text-gray-400">({t('common.optional')})</span></label>
                        <textarea name="description" value={form.description} onChange={handleChange}
                            className="input h-16 resize-none" placeholder={t('groups.description_placeholder')} />
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={onClose} className="btn-secondary" disabled={isSaving}>
                            {t('common.cancel')}
                        </button>
                        <button type="submit" className="btn-primary inline-flex items-center gap-2" disabled={isSaving}>
                            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                            {isSaving ? t('common.saving') : isNew ? t('groups.add_group') : t('common.save')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

interface GroupEditorProps {
    campId: string;
}

export function GroupEditor({ campId }: GroupEditorProps) {
    const { t } = useTranslation();
    const { groups, enrollments, deleteGroup } = useDataStore();
    const [showModal, setShowModal] = useState(false);
    const [editing, setEditing] = useState<Group | undefined>(undefined);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [viewingGroup, setViewingGroup] = useState<Group | null>(null);

    const campGroups = useMemo(
        () => groups.filter(g => g.camp_id === campId).sort((a, b) => {
            const aMin = a.age_min ?? 999;
            const bMin = b.age_min ?? 999;
            return aMin - bMin;
        }),
        [groups, campId]
    );

    // Contar inscripciones por grupo desde el store (dinámico, no el contador estático)
    const enrollmentCountByGroup = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const e of enrollments) {
            if (e.group_id && e.status !== 'cancelled') {
                counts[e.group_id] = (counts[e.group_id] ?? 0) + 1;
            }
        }
        return counts;
    }, [enrollments]);

    const handleDelete = async (group: Group) => {
        const ok = await confirmDialog({
            title: t('groups.confirm_delete', { name: group.name }),
            confirmLabel: t('common.confirm_delete', { defaultValue: 'Eliminar' }),
            tone: 'danger',
        });
        if (!ok) return;
        setDeleting(group.id);
        const { error } = await supabase.from('groups').delete().eq('id', group.id);
        if (error) { toast.error(t('groups.error_delete') + error.message); }
        else { deleteGroup(group.id); }
        setDeleting(null);
    };

    const openEdit = (group: Group) => { setEditing(group); setShowModal(true); };
    const openNew = () => { setEditing(undefined); setShowModal(true); };
    const closeModal = () => { setShowModal(false); setEditing(undefined); };

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">
                    {campGroups.length === 0
                        ? 'Sin grupos. Añade grupos para poder asignar monitores y distribuir niños automáticamente.'
                        : `${campGroups.length} grupo${campGroups.length !== 1 ? 's' : ''} configurado${campGroups.length !== 1 ? 's' : ''}`}
                </p>
                <button onClick={openNew} className="btn-primary inline-flex items-center gap-2 text-sm py-1.5">
                    <Plus className="w-4 h-4" />
                    {t('groups.add_group')}
                </button>
            </div>

            {campGroups.length === 0 ? (
                <div className="border-2 border-dashed border-gray-200 rounded-xl py-12 text-center text-gray-400">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">{t('groups.empty_state')}</p>
                </div>
            ) : (
                <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                    {campGroups.map(group => (
                        <div key={group.id} className="flex items-center gap-4 px-4 py-3 bg-white hover:bg-gray-50 cursor-pointer"
                             onClick={() => setViewingGroup(group)}>
                            {/* Color dot */}
                            <div
                                className="w-4 h-4 rounded-full flex-shrink-0"
                                style={{ backgroundColor: group.color ?? '#6366f1' }}
                            />

                            {/* Name + age range */}
                            <div className="flex-1 min-w-0">
                                <p className="font-medium text-gray-900">{group.name}</p>
                                {(group.age_min != null && group.age_max != null) ? (
                                    <p className="text-xs text-gray-500">
                                        {group.age_min}–{group.age_max} años
                                    </p>
                                ) : (
                                    <p className="text-xs text-amber-500">{t('groups.no_age_range')}</p>
                                )}
                            </div>

                            {/* Capacity */}
                            <div className="text-sm text-gray-500 flex-shrink-0">
                                <span className="font-medium text-gray-700">{enrollmentCountByGroup[group.id] ?? 0}</span>
                                {group.max_capacity ? `/${group.max_capacity}` : ''} {t('groups.children_plural')}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                                <button
                                    onClick={() => openEdit(group)}
                                    className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                    title="Editar"
                                >
                                    <Edit className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={() => handleDelete(group)}
                                    disabled={deleting === group.id}
                                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Eliminar"
                                >
                                    {deleting === group.id
                                        ? <Loader2 className="w-4 h-4 animate-spin" />
                                        : <Trash2 className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showModal && (
                <GroupModal campId={campId} group={editing} onClose={closeModal} />
            )}

            {viewingGroup && (
                <GroupChildrenModal
                    group={viewingGroup}
                    campId={campId}
                    onClose={() => setViewingGroup(null)}
                />
            )}
        </div>
    );
}
