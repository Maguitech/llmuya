import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { X, UserMinus, Loader2, AlertCircle } from 'lucide-react';
import type { Child, DailyAttendance } from '../../types';

interface EarlyPickupModalProps {
    child: Child;
    attendanceRecord: DailyAttendance;
    onClose: () => void;
}

export function EarlyPickupModal({ child, attendanceRecord, onClose }: EarlyPickupModalProps) {
    const { t } = useTranslation();
    const { updateAttendance } = useDataStore();

    const RELATIONSHIP_OPTIONS = [
        { value: 'padre', label: t('relationships.padre') },
        { value: 'madre', label: t('relationships.madre') },
        { value: 'abuelo', label: t('relationships.abuelo') },
        { value: 'tio', label: t('relationships.tio') },
        { value: 'hermano', label: t('relationships.hermano') },
        { value: 'otro', label: t('relationships.otro') },
    ];
    const [form, setForm] = useState({
        picked_up_by_name: '',
        picked_up_by_relationship: 'padre',
        picked_up_by_dni: '',
        pickup_authorized: true,
    });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        setForm(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
        }));
    };

    const handleConfirm = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.picked_up_by_name.trim()) {
            setError(t('attendance.error_pickup_name_required'));
            return;
        }

        setError('');
        setIsSaving(true);

        const patch = {
            status: 'early_pickup' as const,
            check_out_at: new Date().toISOString(),
            picked_up_by_name: form.picked_up_by_name.trim(),
            picked_up_by_relationship: form.picked_up_by_relationship,
            picked_up_by_dni: form.picked_up_by_dni.trim() || undefined,
            pickup_authorized: form.pickup_authorized,
        };

        const { error: updateError } = await supabase
            .from('daily_attendance')
            .update(patch)
            .eq('id', attendanceRecord.id);

        if (updateError) {
            setError(updateError.message);
            setIsSaving(false);
            return;
        }

        updateAttendance(attendanceRecord.id, patch);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 animate-fadeIn" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-5">
                    <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <UserMinus className="w-5 h-5 text-orange-500" />
                        {t('attendance.early_pickup_title')}
                    </h2>
                    <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <p className="text-sm text-gray-600 mb-5">
                    Registrando salida anticipada de <span className="font-semibold">{child.first_name} {child.last_name}</span>.
                </p>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        {error}
                    </div>
                )}

                <form onSubmit={handleConfirm} className="space-y-4">
                    <div>
                        <label className="label">{t('attendance.pickup_person')}</label>
                        <input
                            name="picked_up_by_name"
                            value={form.picked_up_by_name}
                            onChange={handleChange}
                            className="input"
                            placeholder="Nombre completo"
                            required
                            autoFocus
                        />
                    </div>

                    <div>
                        <label className="label">{t('attendance.pickup_relationship')}</label>
                        <select
                            name="picked_up_by_relationship"
                            value={form.picked_up_by_relationship}
                            onChange={handleChange}
                            className="input"
                        >
                            {RELATIONSHIP_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="label">DNI <span className="text-gray-400">(opcional)</span></label>
                        <input
                            name="picked_up_by_dni"
                            value={form.picked_up_by_dni}
                            onChange={handleChange}
                            className="input"
                            placeholder="12345678A"
                        />
                    </div>

                    <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
                        <input
                            type="checkbox"
                            name="pickup_authorized"
                            checked={form.pickup_authorized}
                            onChange={handleChange}
                            className="accent-orange-500 w-4 h-4"
                        />
                        <span className="text-sm font-medium text-gray-700">Persona autorizada para recoger al niño</span>
                    </label>

                    {!form.pickup_authorized && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 flex-shrink-0" />
                            Atención: estás registrando una recogida por persona NO autorizada.
                        </div>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={onClose} className="btn-secondary" disabled={isSaving}>
                            {t('common.cancel')}
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="inline-flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-medium rounded-xl transition-colors disabled:opacity-50"
                        >
                            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserMinus className="w-4 h-4" />}
                            {isSaving ? t('common.saving') : t('attendance.early_pickup')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
