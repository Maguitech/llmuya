import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { confirmDialog, toast } from '../../components/ui/feedback';
import {
    Plus, Edit, Trash2, X, Save, Loader2, AlertCircle, Calendar
} from 'lucide-react';
import type { Week } from '../../types';

interface WeekModalProps {
    campId: string;
    week?: Week;
    nextWeekNumber: number;
    onClose: () => void;
}

function WeekModal({ campId, week, nextWeekNumber, onClose }: WeekModalProps) {
    const { t } = useTranslation();
    const { addWeek, updateWeek } = useDataStore();
    const isNew = !week;

    const [form, setForm] = useState({
        week_number: week?.week_number ?? nextWeekNumber,
        name: week?.name ?? '',
        start_date: week?.start_date ?? '',
        end_date: week?.end_date ?? '',
        has_vivac: week?.has_vivac ?? false,
        vivac_date: week?.vivac_date ?? '',
        theme: week?.theme ?? '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        if (type === 'checkbox') {
            setForm(prev => ({ ...prev, [name]: (e.target as HTMLInputElement).checked }));
        } else if (type === 'number') {
            setForm(prev => ({ ...prev, [name]: Number(value) }));
        } else {
            setForm(prev => ({ ...prev, [name]: value }));
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.start_date || !form.end_date) { setError(t('weeks.error_dates_required')); return; }
        if (form.start_date > form.end_date) { setError(t('weeks.error_date_order')); return; }

        setError('');
        setIsSaving(true);

        const payload = {
            camp_id: campId,
            week_number: form.week_number,
            name: form.name.trim() || undefined,
            start_date: form.start_date,
            end_date: form.end_date,
            has_vivac: form.has_vivac,
            vivac_date: form.has_vivac && form.vivac_date ? form.vivac_date : undefined,
            theme: form.theme.trim() || undefined,
        };

        try {
            if (isNew) {
                const { data, error: err } = await supabase
                    .from('weeks').insert(payload).select().single();
                if (err) throw new Error(err.message);
                addWeek(data);
            } else {
                const { error: err } = await supabase
                    .from('weeks').update(payload).eq('id', week.id);
                if (err) throw new Error(err.message);
                updateWeek(week.id, payload);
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
                        {isNew ? t('weeks.title_new') : t('weeks.title_edit')}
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
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="label">Número de semana</label>
                            <input name="week_number" type="number" min="1"
                                value={form.week_number} onChange={handleChange}
                                className="input" required />
                        </div>
                        <div>
                            <label className="label">{t('weeks.name_label')} <span className="text-gray-400">({t('common.optional')})</span></label>
                            <input name="name" value={form.name} onChange={handleChange}
                                className="input" placeholder={t('weeks.name_placeholder')} />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="label">Fecha inicio</label>
                            <input name="start_date" type="date"
                                value={form.start_date} onChange={handleChange}
                                className="input" required />
                        </div>
                        <div>
                            <label className="label">Fecha fin</label>
                            <input name="end_date" type="date"
                                value={form.end_date} onChange={handleChange}
                                className="input" required />
                        </div>
                    </div>

                    <div>
                        <label className="label">{t('weeks.theme_label')} <span className="text-gray-400">({t('common.optional')})</span></label>
                        <input name="theme" value={form.theme} onChange={handleChange}
                            className="input" placeholder={t('weeks.theme_placeholder')} />
                    </div>

                    <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
                        <input type="checkbox" name="has_vivac" checked={form.has_vivac}
                            onChange={handleChange} className="accent-indigo-600 w-4 h-4" />
                        <span className="text-sm font-medium text-gray-700">Tiene vivac (noche al aire libre)</span>
                    </label>

                    {form.has_vivac && (
                        <div>
                            <label className="label">Fecha del vivac</label>
                            <input name="vivac_date" type="date"
                                value={form.vivac_date} onChange={handleChange}
                                className="input" />
                        </div>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={onClose} className="btn-secondary" disabled={isSaving}>
                            {t('common.cancel')}
                        </button>
                        <button type="submit" className="btn-primary inline-flex items-center gap-2" disabled={isSaving}>
                            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                            {isSaving ? t('common.saving') : isNew ? t('weeks.create_week') : t('weeks.save_week')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

interface WeekEditorProps {
    campId: string;
}

export function WeekEditor({ campId }: WeekEditorProps) {
    const { t } = useTranslation();
    const { weeks, deleteWeek } = useDataStore();
    const [showModal, setShowModal] = useState(false);
    const [editing, setEditing] = useState<Week | undefined>(undefined);
    const [deleting, setDeleting] = useState<string | null>(null);

    const campWeeks = useMemo(
        () => weeks.filter(w => w.camp_id === campId).sort((a, b) => a.week_number - b.week_number),
        [weeks, campId]
    );

    const nextWeekNumber = campWeeks.length > 0
        ? Math.max(...campWeeks.map(w => w.week_number)) + 1
        : 1;

    const handleDelete = async (week: Week) => {
        const label = week.name || `Semana ${week.week_number}`;
        const ok = await confirmDialog({
            title: t('weeks.confirm_delete', { name: label }),
            confirmLabel: t('common.confirm_delete', { defaultValue: 'Eliminar' }),
            tone: 'danger',
        });
        if (!ok) return;
        setDeleting(week.id);
        const { error } = await supabase.from('weeks').delete().eq('id', week.id);
        if (error) { toast.error('Error al eliminar: ' + error.message); }
        else { deleteWeek(week.id); }
        setDeleting(null);
    };

    const openEdit = (week: Week) => { setEditing(week); setShowModal(true); };
    const openNew = () => { setEditing(undefined); setShowModal(true); };
    const closeModal = () => { setShowModal(false); setEditing(undefined); };

    const fmt = (d: string) => new Date(d).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">
                    {campWeeks.length === 0
                        ? 'Sin semanas configuradas. Los monitores no podrán ser asignados hasta crear semanas.'
                        : `${campWeeks.length} semana${campWeeks.length !== 1 ? 's' : ''} configurada${campWeeks.length !== 1 ? 's' : ''}`}
                </p>
                <button onClick={openNew} className="btn-primary inline-flex items-center gap-2 text-sm py-1.5">
                    <Plus className="w-4 h-4" />
                    {t('weeks.create_week')}
                </button>
            </div>

            {campWeeks.length === 0 ? (
                <div className="border-2 border-dashed border-gray-200 rounded-xl py-12 text-center text-gray-400">
                    <Calendar className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Aún no hay semanas</p>
                </div>
            ) : (
                <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                    {campWeeks.map(week => (
                        <div key={week.id} className="flex items-center gap-4 px-4 py-3 bg-white hover:bg-gray-50">
                            {/* Week number badge */}
                            <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 text-sm font-bold flex items-center justify-center flex-shrink-0">
                                {week.week_number}
                            </div>

                            {/* Name + dates */}
                            <div className="flex-1 min-w-0">
                                <p className="font-medium text-gray-900">
                                    {week.name || `Semana ${week.week_number}`}
                                </p>
                                <p className="text-xs text-gray-500">
                                    {fmt(week.start_date)} – {fmt(week.end_date)}
                                    {week.theme ? ` · ${week.theme}` : ''}
                                </p>
                            </div>

                            {/* Vivac badge */}
                            {week.has_vivac && (
                                <span className="hidden sm:inline-block text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium flex-shrink-0">
                                    Vivac
                                </span>
                            )}

                            {/* Actions */}
                            <div className="flex items-center gap-1 flex-shrink-0">
                                <button
                                    onClick={() => openEdit(week)}
                                    className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                    title="Editar"
                                >
                                    <Edit className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={() => handleDelete(week)}
                                    disabled={deleting === week.id}
                                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Eliminar"
                                >
                                    {deleting === week.id
                                        ? <Loader2 className="w-4 h-4 animate-spin" />
                                        : <Trash2 className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showModal && (
                <WeekModal
                    campId={campId}
                    week={editing}
                    nextWeekNumber={nextWeekNumber}
                    onClose={closeModal}
                />
            )}
        </div>
    );
}
