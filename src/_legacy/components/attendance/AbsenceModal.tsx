import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Calendar, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import type { Child } from '../../types';

interface AbsenceModalProps {
    child: Child;
    onClose: () => void;
}

export function AbsenceModal({ child, onClose }: AbsenceModalProps) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const { enrollments, addAbsenceNotification, addCommunication } = useDataStore();

    const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
    const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
    const [reason, setReason] = useState('');
    const [isMedical, setIsMedical] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!user?.organization_id) {
            setError(t('attendance.error_no_org'));
            return;
        }

        // Find active enrollment for this child
        const enrollment = enrollments.find(e =>
            e.child_id === child.id && e.status !== 'cancelled' && e.status !== 'completed'
        );

        if (!enrollment) {
            setError(t('attendance.error_no_enrollment'));
            return;
        }

        setIsSaving(true);

        try {
            // 1. Create absence notification
            const { data: absData, error: absError } = await supabase
                .from('absence_notifications')
                .insert({
                    child_id: child.id,
                    enrollment_id: enrollment.id,
                    start_date: startDate,
                    end_date: endDate,
                    reason,
                    is_medical: isMedical,
                    is_active: true,
                    requires_justification: false,
                    requires_approval: false,
                })
                .select()
                .single();

            if (absError) throw new Error(absError.message);
            addAbsenceNotification(absData);

            // 2. Create communication record to notify staff
            const direction = user.role === 'parent' ? 'parent_to_staff' : 'staff_to_staff';
            const { data: commData, error: commError } = await supabase
                .from('communications')
                .insert({
                    organization_id: user.organization_id,
                    type: 'absence_notification',
                    direction,
                    status: 'sent',
                    child_id: child.id,
                    enrollment_id: enrollment.id,
                    subject: `Ausencia: ${child.first_name} ${child.last_name}`,
                    message: `Notificación de ausencia del ${startDate} al ${endDate}. Motivo: ${reason}${isMedical ? ' (Baja médica)' : ''}`,
                    sent_at: new Date().toISOString(),
                })
                .select()
                .single();

            if (!commError && commData) addCommunication(commData);

            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : t('attendance.error_saving'));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-md animate-scaleIn">
                <div className="flex items-center justify-between p-6 border-b border-gray-100">
                    <h2 className="text-xl font-bold text-gray-900">{t('attendance.absence_title')}</h2>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
                        <X className="w-6 h-6" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    <div className="bg-blue-50 p-4 rounded-lg flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
                        <div>
                            <p className="font-medium text-blue-900">{child.first_name} {child.last_name}</p>
                            <p className="text-sm text-blue-700">{t('attendance.notify_absence')}</p>
                        </div>
                    </div>

                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('attendance.from')}</label>
                            <div className="relative">
                                <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                                <input
                                    type="date"
                                    required
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    className="input pl-10"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('attendance.to')}</label>
                            <div className="relative">
                                <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                                <input
                                    type="date"
                                    required
                                    value={endDate}
                                    min={startDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    className="input pl-10"
                                />
                            </div>
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('attendance.reason')}</label>
                        <textarea
                            required
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="input min-h-[100px]"
                            placeholder={t('attendance.reason_placeholder')}
                        />
                    </div>

                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            id="isMedical"
                            checked={isMedical}
                            onChange={(e) => setIsMedical(e.target.checked)}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <label htmlFor="isMedical" className="text-sm text-gray-700">
                            {t('attendance.medical_leave')}
                        </label>
                    </div>

                    <div className="flex gap-3 pt-4">
                        <button type="button" onClick={onClose} className="btn-secondary flex-1" disabled={isSaving}>
                            {t('common.cancel')}
                        </button>
                        <button type="submit" className="btn-primary flex-1 inline-flex items-center justify-center gap-2" disabled={isSaving}>
                            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {isSaving ? t('common.saving') : t('attendance.save_absence')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
