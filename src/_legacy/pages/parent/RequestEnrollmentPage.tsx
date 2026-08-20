import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { ArrowLeft, Send, Loader2, Check, AlertCircle } from 'lucide-react';
import type { Child, Week } from '../../types';

export function RequestEnrollmentPage() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { camps, portalSettings } = useDataStore();

    if (!portalSettings.requests_enabled) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                    <AlertCircle className="w-8 h-8 text-gray-400" />
                </div>
                <h2 className="text-lg font-semibold text-gray-700 mb-1">{t('requestEnrollment.disabled_title')}</h2>
                <p className="text-sm text-gray-500 mb-4">{t('requestEnrollment.disabled_msg')}</p>
                <button onClick={() => navigate('/')} className="btn-secondary text-sm">{t('requestEnrollment.back_home')}</button>
            </div>
        );
    }

    const [children, setChildren] = useState<Child[]>([]);
    const [childFamilyMap, setChildFamilyMap] = useState<Record<string, string>>({});
    const [weeks, setWeeks] = useState<Week[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');

    const [selectedChild, setSelectedChild] = useState('');
    const [selectedCamp, setSelectedCamp] = useState('');
    const [selectedWeeks, setSelectedWeeks] = useState<string[]>([]);
    const [reason, setReason] = useState('');

    useEffect(() => {
        if (!user?.id) return;
        const orFilter = user.email
            ? `user_id.eq.${user.id},email.ilike.${user.email}`
            : `user_id.eq.${user.id}`;
        supabase
            .from('families')
            .select('id, user_id, children_families(child_id)')
            .or(orFilter)
            .then(async ({ data }) => {
                if (!data || data.length === 0) { setLoading(false); return; }

                // Auto-link families found by email (user_id was null) to this auth user
                const needsLink = data.some((f: { user_id: string | null }) => !f.user_id);
                if (needsLink) {
                    await supabase.rpc('link_family_to_current_user');
                }

                const map: Record<string, string> = {};
                const childIds: string[] = [];
                for (const fam of data) {
                    for (const cf of (fam.children_families as { child_id: string }[])) {
                        map[cf.child_id] = fam.id;
                        childIds.push(cf.child_id);
                    }
                }
                setChildFamilyMap(map);
                if (childIds.length > 0) {
                    const { data: kids } = await supabase.from('children').select('*').in('id', childIds);
                    setChildren(kids ?? []);
                    if (childIds.length === 1) setSelectedChild(childIds[0]);
                }
                setLoading(false);
            });
    }, [user?.id]);

    useEffect(() => {
        if (!selectedCamp) { setWeeks([]); setSelectedWeeks([]); return; }
        supabase.from('weeks').select('*').eq('camp_id', selectedCamp).order('week_number')
            .then(({ data }) => {
                setWeeks(data ?? []);
                setSelectedWeeks([]);
            });
    }, [selectedCamp]);

    const toggleWeek = (id: string) => {
        setSelectedWeeks(prev =>
            prev.includes(id) ? prev.filter(w => w !== id) : [...prev, id]
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (!selectedChild || !selectedCamp || selectedWeeks.length === 0) {
            setError(t('requestEnrollment.validation_error'));
            return;
        }
        setSubmitting(true);
        try {
            const { error: err } = await supabase.from('center_change_requests').insert({
                organization_id: user!.organization_id,
                family_id: childFamilyMap[selectedChild],
                child_id: selectedChild,
                camp_id: selectedCamp,
                week_ids: selectedWeeks,
                reason: reason || null,
                status: 'pending',
            });
            if (err) throw new Error(err.message);
            setSubmitted(true);
        } catch (err) {
            setError(err instanceof Error ? err.message : t('errors.generic_save'));
        } finally {
            setSubmitting(false);
        }
    };

    const formatWeekLabel = (w: Week) => {
        const start = new Date(w.start_date + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
        const end = new Date(w.end_date + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
        return `${w.name || `Semana ${w.week_number}`} · ${start} – ${end}`;
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (submitted) {
        return (
            <div className="max-w-lg mx-auto animate-fadeIn">
                <div className="card text-center py-12">
                    <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Check className="w-8 h-8 text-green-600" />
                    </div>
                    <h2 className="text-xl font-bold text-gray-900 mb-2">{t('requestEnrollment.success_title')}</h2>
                    <p className="text-gray-500 mb-6">{t('requestEnrollment.success_msg')}</p>
                    <button onClick={() => navigate('/')} className="btn-primary">
                        {t('requestEnrollment.back_home')}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-lg mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-3">
                <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500">
                    <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                    <h1 className="text-xl font-bold text-gray-900">{t('requestEnrollment.page_title')}</h1>
                    <p className="text-sm text-gray-500">{t('requestEnrollment.page_subtitle')}</p>
                </div>
            </div>

            <div className="card">
                <form onSubmit={handleSubmit} className="space-y-5">
                    {/* Hijo */}
                    {children.length > 1 && (
                        <div>
                            <label className="label">{t('requestEnrollment.child_label')}</label>
                            <select
                                className="input"
                                value={selectedChild}
                                onChange={e => setSelectedChild(e.target.value)}
                                required
                            >
                                <option value="">{t('requestEnrollment.child_placeholder')}</option>
                                {children.map(c => (
                                    <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {children.length === 1 && (
                        <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl">
                            <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center text-sm font-bold text-blue-600">
                                {children[0].first_name.charAt(0)}{children[0].last_name.charAt(0)}
                            </div>
                            <div>
                                <p className="text-xs text-gray-500">{t('requestEnrollment.request_for')}</p>
                                <p className="font-semibold text-gray-900">{children[0].first_name} {children[0].last_name}</p>
                            </div>
                        </div>
                    )}

                    {/* Centro */}
                    <div>
                        <label className="label">{t('requestEnrollment.center_label')}</label>
                        <select
                            className="input"
                            value={selectedCamp}
                            onChange={e => setSelectedCamp(e.target.value)}
                            required
                        >
                            <option value="">{t('requestEnrollment.center_placeholder')}</option>
                            {camps.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Semanas */}
                    {selectedCamp && (
                        <div>
                            <label className="label">{t('requestEnrollment.weeks_label')}</label>
                            {weeks.length === 0 ? (
                                <p className="text-sm text-gray-400 italic">{t('requestEnrollment.no_weeks')}</p>
                            ) : (
                                <div className="space-y-2">
                                    {weeks.map(w => (
                                        <label
                                            key={w.id}
                                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                                                selectedWeeks.includes(w.id)
                                                    ? 'border-blue-500 bg-blue-50'
                                                    : 'border-gray-200 hover:border-gray-300'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={selectedWeeks.includes(w.id)}
                                                onChange={() => toggleWeek(w.id)}
                                                className="w-4 h-4 rounded"
                                            />
                                            <span className="text-sm text-gray-800">{formatWeekLabel(w)}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Motivo opcional */}
                    <div>
                        <label className="label">{t('requestEnrollment.reason_label')} <span className="text-gray-400 font-normal">({t('common.optional')})</span></label>
                        <textarea
                            className="input resize-none"
                            rows={3}
                            value={reason}
                            onChange={e => setReason(e.target.value)}
                            placeholder={t('requestEnrollment.reason_placeholder')}
                        />
                    </div>

                    {error && (
                        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                            <AlertCircle className="w-4 h-4 flex-shrink-0" />
                            {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={submitting}
                        className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        {submitting ? t('requestEnrollment.sending') : t('requestEnrollment.submit')}
                    </button>
                </form>
            </div>
        </div>
    );
}
