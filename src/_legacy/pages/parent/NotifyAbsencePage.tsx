import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { Calendar, CheckCircle, AlertCircle, Loader2, Trash2 } from 'lucide-react';
import type { Child, AbsenceNotification, Enrollment } from '../../types';

interface ChildEnrollment {
    child: Child;
    enrollment: Enrollment;
}

// ISO weekday 1=Mon … 7=Sun from a YYYY-MM-DD string (local time)
function getISODay(dateStr: string): number {
    const [y, m, d] = dateStr.split('-').map(Number);
    const day = new Date(y, m - 1, d).getDay(); // 0=Sun
    return day === 0 ? 7 : day;
}

// All YYYY-MM-DD dates between two dates inclusive
function datesInRange(start: string, end: string): string[] {
    const out: string[] = [];
    const [sy, sm, sd] = start.split('-').map(Number);
    const [ey, em, ed] = end.split('-').map(Number);
    const cur = new Date(sy, sm - 1, sd);
    const last = new Date(ey, em - 1, ed);
    while (cur <= last) {
        out.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`);
        cur.setDate(cur.getDate() + 1);
    }
    return out;
}

export function NotifyAbsencePage() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const { absenceNotifications, addAbsenceNotification, addCommunication } = useDataStore();
    const [childEnrollments, setChildEnrollments] = useState<ChildEnrollment[]>([]);
    // childId -> set of contracted dates (YYYY-MM-DD) where the child has any service
    const [contractedByChild, setContractedByChild] = useState<Record<string, Set<string>>>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');

    const today = new Date().toISOString().split('T')[0];
    const [selectedChildId, setSelectedChildId] = useState('');
    const [startDate, setStartDate] = useState(today);
    const [endDate, setEndDate] = useState(today);
    const [reason, setReason] = useState('');
    const [isMedical, setIsMedical] = useState(false);

    useEffect(() => {
        if (!user?.id) return;

        const load = async () => {
            const orFilter = user.email
                ? `user_id.eq.${user.id},email.ilike.${user.email}`
                : `user_id.eq.${user.id}`;
            const { data: familiesData } = await supabase
                .from('families')
                .select('id, children_families(child_id)')
                .or(orFilter);

            if (!familiesData || familiesData.length === 0) { setLoading(false); return; }

            const childIds = familiesData.flatMap(f =>
                (f.children_families as { child_id: string }[]).map(cf => cf.child_id)
            );
            if (childIds.length === 0) { setLoading(false); return; }

            const [childrenRes, enrollmentsRes] = await Promise.all([
                supabase.from('children').select('*').in('id', childIds),
                supabase.from('enrollments').select('*').in('child_id', childIds).not('status', 'in', '(cancelled,completed)'),
            ]);

            const children = childrenRes.data ?? [];
            const enrollments = enrollmentsRes.data ?? [];

            const pairs: ChildEnrollment[] = [];
            for (const child of children) {
                const enrollment = enrollments.find(e => e.child_id === child.id);
                if (enrollment) pairs.push({ child, enrollment });
            }

            // Build the set of contracted dates per child from enrollment_services + weeks
            const enrollmentIds = pairs.map(p => p.enrollment.id);
            const enrollToChild: Record<string, string> = {};
            pairs.forEach(p => { enrollToChild[p.enrollment.id] = p.child.id; });

            if (enrollmentIds.length > 0) {
                const { data: esData } = await supabase
                    .from('enrollment_services')
                    .select('enrollment_id, days, weeks(start_date, end_date)')
                    .in('enrollment_id', enrollmentIds);

                const map: Record<string, Set<string>> = {};
                for (const es of (esData ?? []) as unknown as { enrollment_id: string; days: number[] | null; weeks: { start_date: string; end_date: string } | null }[]) {
                    const childId = enrollToChild[es.enrollment_id];
                    if (!childId || !es.weeks) continue;
                    const allowedDays = es.days && es.days.length > 0 ? es.days : [1, 2, 3, 4, 5];
                    if (!map[childId]) map[childId] = new Set<string>();
                    for (const date of datesInRange(es.weeks.start_date, es.weeks.end_date)) {
                        if (allowedDays.includes(getISODay(date))) map[childId].add(date);
                    }
                }
                setContractedByChild(map);
            }

            setChildEnrollments(pairs);
            if (pairs.length === 1) setSelectedChildId(pairs[0].child.id);
            setLoading(false);
        };

        load();
    }, [user?.id]);

    const allMyAbsences = absenceNotifications.filter(n =>
        childEnrollments.some(ce => ce.child.id === n.child_id) && n.is_active
    );

    // Contracted dates for the currently selected child (only future ones matter)
    const selectedContracted = selectedChildId ? contractedByChild[selectedChildId] : undefined;
    const futureContracted = selectedContracted
        ? [...selectedContracted].filter(d => d >= today).sort()
        : [];
    const contractMin = futureContracted[0];
    const contractMax = futureContracted[futureContracted.length - 1];
    const minDate = contractMin && contractMin > today ? contractMin : today;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        const pair = childEnrollments.find(ce => ce.child.id === selectedChildId);
        if (!pair || !user?.organization_id) return;

        // Validate the range against contracted days
        const contracted = contractedByChild[selectedChildId];
        if (!contracted || contracted.size === 0) {
            setError(t('notifyAbsence.no_contracted_days'));
            return;
        }
        const rangeContractedDays = datesInRange(startDate, endDate).filter(d => contracted.has(d));
        if (rangeContractedDays.length === 0) {
            setError(t('notifyAbsence.no_contracted_in_range'));
            return;
        }

        setSaving(true);
        try {
            const { data: absData, error: absError } = await supabase
                .rpc('notify_absence', {
                    p_child_id: pair.child.id,
                    p_enrollment_id: pair.enrollment.id,
                    p_start_date: startDate,
                    p_end_date: endDate,
                    p_reason: reason,
                    p_is_medical: isMedical,
                })
                .single();

            if (absError) throw new Error(absError.message);
            addAbsenceNotification(absData as AbsenceNotification);

            const { data: commData, error: commError } = await supabase
                .from('communications')
                .insert({
                    organization_id: user.organization_id,
                    type: 'absence_notification',
                    direction: 'parent_to_staff',
                    status: 'sent',
                    from_user_id: user.id,
                    child_id: pair.child.id,
                    enrollment_id: pair.enrollment.id,
                    subject: `Ausencia: ${pair.child.first_name} ${pair.child.last_name}`,
                    message: `Notificación de ausencia del ${startDate} al ${endDate}. Motivo: ${reason}${isMedical ? ' (Baja médica)' : ''}`,
                    sent_at: new Date().toISOString(),
                })
                .select()
                .single();

            if (!commError && commData) addCommunication(commData);

            // Reset form
            setReason('');
            setIsMedical(false);
            setStartDate(today);
            setEndDate(today);
            setSuccess(true);
            setTimeout(() => setSuccess(false), 4000);
        } catch (err) {
            setError(err instanceof Error ? err.message : t('attendance.error_saving'));
        } finally {
            setSaving(false);
        }
    };

    const handleCancel = async (notif: AbsenceNotification) => {
        const { error } = await supabase
            .from('absence_notifications')
            .update({ is_active: false })
            .eq('id', notif.id);

        if (!error) {
            // Update local store by removing from active absences
            // The store doesn't have a removeAbsenceNotification action, so we reload
            supabase.from('absence_notifications').select('*').eq('is_active', true)
                .then(({ data }) => {
                    if (data) useDataStore.getState().setAbsenceNotifications(data);
                });
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (childEnrollments.length === 0) {
        return (
            <div className="card text-center py-12">
                <Calendar className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('notifyAbsence.no_enrollments_title')}</h3>
                <p className="text-gray-500">{t('notifyAbsence.no_enrollments_desc')}</p>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fadeIn">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">{t('notifyAbsence.page_title')}</h1>
                <p className="text-gray-500 mt-1">{t('notifyAbsence.page_subtitle')}</p>
            </div>

            {/* Form */}
            <div className="card">
                <form onSubmit={handleSubmit} className="space-y-5">
                    {success && (
                        <div className="p-4 bg-green-50 border border-green-200 rounded-xl flex items-center gap-3 text-green-800">
                            <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                            {t('notifyAbsence.success')}
                        </div>
                    )}
                    {error && (
                        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3 text-red-800">
                            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
                            {error}
                        </div>
                    )}

                    {/* Child selector */}
                    {childEnrollments.length > 1 && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('notifyAbsence.child_label')}</label>
                            <select
                                required
                                value={selectedChildId}
                                onChange={e => setSelectedChildId(e.target.value)}
                                className="input"
                            >
                                <option value="">{t('notifyAbsence.select_child')}</option>
                                {childEnrollments.map(({ child }) => (
                                    <option key={child.id} value={child.id}>
                                        {child.first_name} {child.last_name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {childEnrollments.length === 1 && (
                        <div className="p-4 bg-blue-50 rounded-xl flex items-center gap-3">
                            <div className="w-10 h-10 bg-blue-200 rounded-full flex items-center justify-center font-bold text-blue-700">
                                {childEnrollments[0].child.first_name.charAt(0)}
                            </div>
                            <div>
                                <p className="font-medium text-blue-900">
                                    {childEnrollments[0].child.first_name} {childEnrollments[0].child.last_name}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Dates */}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('attendance.from')}</label>
                            <input
                                type="date"
                                required
                                min={minDate}
                                max={contractMax}
                                value={startDate}
                                onChange={e => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value); }}
                                className="input"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('attendance.to')}</label>
                            <input
                                type="date"
                                required
                                min={startDate}
                                max={contractMax}
                                value={endDate}
                                onChange={e => setEndDate(e.target.value)}
                                className="input"
                            />
                        </div>
                    </div>
                    {selectedChildId && futureContracted.length === 0 && (
                        <p className="text-sm text-amber-600 flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 flex-shrink-0" />
                            {t('notifyAbsence.no_contracted_days')}
                        </p>
                    )}
                    {selectedChildId && contractMin && contractMax && (
                        <p className="text-xs text-gray-400">
                            {t('notifyAbsence.contracted_period')}: {new Date(contractMin + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – {new Date(contractMax + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                        </p>
                    )}

                    {/* Reason */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('attendance.reason')}</label>
                        <textarea
                            required
                            value={reason}
                            onChange={e => setReason(e.target.value)}
                            rows={3}
                            className="input"
                            placeholder={t('attendance.reason_placeholder')}
                        />
                    </div>

                    {/* Medical */}
                    <label className="flex items-center gap-3 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={isMedical}
                            onChange={e => setIsMedical(e.target.checked)}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                        />
                        <span className="text-sm text-gray-700">{t('attendance.medical_leave')}</span>
                    </label>

                    <button
                        type="submit"
                        disabled={saving || (!selectedChildId && childEnrollments.length > 1) || (!!selectedChildId && futureContracted.length === 0)}
                        className="btn-primary w-full flex items-center justify-center gap-2"
                    >
                        {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                        {saving ? t('notifyAbsence.sending') : t('notifyAbsence.submit')}
                    </button>
                </form>
            </div>

            {/* Active absences */}
            {allMyAbsences.length > 0 && (
                <div className="card">
                    <h2 className="font-semibold text-gray-900 mb-4">{t('notifyAbsence.active_absences')}</h2>
                    <div className="space-y-3">
                        {allMyAbsences.map((notif) => {
                            const ce = childEnrollments.find(ce => ce.child.id === notif.child_id);
                            return (
                                <div key={notif.id} className="flex items-start justify-between gap-4 p-4 bg-purple-50 border border-purple-200 rounded-xl">
                                    <div>
                                        {ce && (
                                            <p className="font-medium text-gray-900 text-sm">{ce.child.first_name} {ce.child.last_name}</p>
                                        )}
                                        <p className="text-sm text-gray-700 mt-0.5">
                                            {notif.start_date === notif.end_date
                                                ? new Date(notif.start_date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
                                                : `${new Date(notif.start_date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${new Date(notif.end_date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
                                            }
                                        </p>
                                        {notif.reason && (
                                            <p className="text-xs text-gray-500 mt-1">{notif.reason}</p>
                                        )}
                                        {notif.is_medical && (
                                            <span className="inline-block mt-1 px-2 py-0.5 bg-red-100 text-red-700 rounded text-xs font-medium">{t('notifyAbsence.medical_badge')}</span>
                                        )}
                                    </div>
                                    <button
                                        onClick={() => handleCancel(notif)}
                                        className="p-1.5 text-gray-400 hover:text-red-600 flex-shrink-0"
                                        title={t('notifyAbsence.cancel_absence_title')}
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
