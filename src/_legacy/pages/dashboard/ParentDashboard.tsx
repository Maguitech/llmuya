import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';

import { supabase } from '../../lib/supabase';
import {
    CalendarOff, Phone, Mail, ChevronRight, Users, ArrowRightLeft,
    Clock, Check, X, AlertCircle, LayoutGrid,
} from 'lucide-react';

interface EnrollmentRequest {
    id: string;
    camp_id: string;
    week_ids: string[];
    status: 'pending' | 'approved' | 'rejected';
    review_notes?: string;
    created_at: string;
    child_id: string;
}

export function ParentDashboard() {
    const { t, i18n } = useTranslation();
    const { user } = useAuth();
    const { communications, absenceNotifications, camps, portalSettings } = useDataStore();
    const [myChildren, setMyChildren] = useState<{ id: string; first_name: string; last_name: string }[]>([]);
    const [requests, setRequests] = useState<(EnrollmentRequest & { child_name: string; camp_name: string })[]>([]);
    const [familyIds, setFamilyIds] = useState<string[]>([]);

    useEffect(() => {
        if (!user?.id) return;
        const orFilter = user.email
            ? `user_id.eq.${user.id},email.ilike.${user.email}`
            : `user_id.eq.${user.id}`;
        supabase
            .from('families')
            .select('id, children_families(child_id)')
            .or(orFilter)
            .then(async ({ data }) => {
                if (!data || data.length === 0) return;
                setFamilyIds(data.map(f => f.id));
                const childIds = data.flatMap(f =>
                    (f.children_families as { child_id: string }[] ?? []).map(cf => cf.child_id)
                );
                if (childIds.length === 0) return;
                const { data: kids } = await supabase.from('children').select('id, first_name, last_name').in('id', childIds);
                setMyChildren(kids ?? []);
            });
    }, [user?.id]);

    // Cargar solicitudes de inscripción del padre
    useEffect(() => {
        if (familyIds.length === 0) return;
        supabase
            .from('center_change_requests')
            .select('id, camp_id, week_ids, status, review_notes, created_at, child_id')
            .in('family_id', familyIds)
            .order('created_at', { ascending: false })
            .limit(5)
            .then(async ({ data }) => {
                if (!data || data.length === 0) return;
                const childIds = [...new Set(data.map(r => r.child_id))];
                const { data: kids } = await supabase.from('children').select('id, first_name, last_name').in('id', childIds);
                const childMap = Object.fromEntries((kids ?? []).map(c => [c.id, `${c.first_name} ${c.last_name}`]));
                setRequests(data.map(r => ({
                    ...r,
                    child_name: childMap[r.child_id] ?? t('parentDashboard.unknown_child'),
                    camp_name: camps.find(c => c.id === r.camp_id)?.name ?? t('parentDashboard.unknown_center'),
                })));
            });
    }, [familyIds, camps]); // eslint-disable-line react-hooks/exhaustive-deps

    const unreadMessages = communications.filter(c =>
        c.direction === 'staff_to_parent' &&
        (!c.to_user_id || c.to_user_id === user?.id) &&
        !c.read_at
    ).length;

    const activeAbsences = absenceNotifications.filter(n => n.is_active);

    const REQUEST_STATUS = {
        pending:  { label: t('requestStatus.pending'),  color: 'bg-amber-50 text-amber-700 border-amber-200',  icon: Clock,  iconColor: 'text-amber-500' },
        approved: { label: t('requestStatus.approved'), color: 'bg-green-50 text-green-700 border-green-200',   icon: Check,  iconColor: 'text-green-500' },
        rejected: { label: t('requestStatus.rejected'), color: 'bg-red-50 text-red-700 border-red-200',         icon: X,      iconColor: 'text-red-500' },
    };

    const locale = i18n.language === 'ca' ? 'ca-ES' : 'es-ES';

    return (
        <div className="space-y-4 animate-fadeIn">
            {/* Header compacto */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-bold text-gray-900">
                        {t('parentDashboard.greeting', { name: user?.first_name || user?.full_name?.split(' ')[0] })}
                    </h1>
                    <p className="text-sm text-gray-500">{t('parentDashboard.portal_title')} · {new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                </div>
                {unreadMessages > 0 && (
                    <span className="px-3 py-1 bg-red-500 text-white text-sm font-bold rounded-full">
                        {unreadMessages} {unreadMessages > 1 ? t('parentDashboard.new_plural') : t('parentDashboard.new_singular')}
                    </span>
                )}
            </div>

            {/* Acciones rápidas */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Link
                    to="/notify-absence"
                    className="flex items-center gap-3 p-3 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition-colors"
                >
                    <div className="p-2 bg-purple-100 rounded-lg">
                        <CalendarOff className="w-5 h-5 text-purple-600" />
                    </div>
                    <div className="min-w-0">
                        <p className="font-semibold text-gray-900 text-sm">{t('parentDashboard.notify_absence')}</p>
                        <p className="text-xs text-gray-500 truncate">{t('parentDashboard.notify_absence_desc')}</p>
                    </div>
                </Link>
                {portalSettings.requests_enabled && (
                    <Link
                        to="/request-enrollment"
                        className="flex items-center gap-3 p-3 bg-green-50 hover:bg-green-100 border border-green-200 rounded-xl transition-colors"
                    >
                        <div className="p-2 bg-green-100 rounded-lg">
                            <ArrowRightLeft className="w-5 h-5 text-green-600" />
                        </div>
                        <div className="min-w-0">
                            <p className="font-semibold text-gray-900 text-sm">{t('parentDashboard.request_center')}</p>
                            <p className="text-xs text-gray-500 truncate">{t('parentDashboard.request_center_desc')}</p>
                        </div>
                    </Link>
                )}
                {portalSettings.services_enabled && (
                    <Link
                        to="/manage-services"
                        className="flex items-center gap-3 p-3 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl transition-colors col-span-2 sm:col-span-1"
                    >
                        <div className="p-2 bg-orange-100 rounded-lg">
                            <LayoutGrid className="w-5 h-5 text-orange-600" />
                        </div>
                        <div className="min-w-0">
                            <p className="font-semibold text-gray-900 text-sm">{t('parentDashboard.manage_services')}</p>
                            <p className="text-xs text-gray-500 truncate">{t('parentDashboard.manage_services_desc')}</p>
                        </div>
                    </Link>
                )}
            </div>

            {/* Hijos */}
            {myChildren.length > 0 && (
                <div className="card p-0 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                        <h2 className="font-semibold text-gray-900 flex items-center gap-2 text-sm">
                            <Users className="w-4 h-4 text-blue-500" />
                            {t('parentDashboard.my_children')}
                        </h2>
                        <Link to="/my-children" className="text-xs text-blue-600 hover:text-blue-700 flex items-center gap-0.5">
                            {t('parentDashboard.view_detail')} <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                    <div className="divide-y divide-gray-50">
                        {myChildren.map(child => (
                            <div key={child.id} className="flex items-center px-4 py-2.5 gap-3">
                                <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-sm font-bold text-blue-600">
                                    {child.first_name.charAt(0)}{child.last_name.charAt(0)}
                                </div>
                                <span className="font-medium text-gray-900 text-sm">{child.first_name} {child.last_name}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Mis solicitudes de inscripción */}
            {requests.length > 0 && (
                <div className="card p-0 overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100">
                        <h2 className="font-semibold text-gray-900 text-sm flex items-center gap-2">
                            <ArrowRightLeft className="w-4 h-4 text-green-600" />
                            {t('parentDashboard.my_requests')}
                        </h2>
                    </div>
                    <div className="divide-y divide-gray-50">
                        {requests.map(req => {
                            const cfg = REQUEST_STATUS[req.status];
                            const Icon = cfg.icon;
                            return (
                                <div key={req.id} className="px-4 py-3 space-y-1.5">
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-gray-900 truncate">
                                                {req.child_name} · {req.camp_name}
                                            </p>
                                            <p className="text-xs text-gray-400">
                                                {new Date(req.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                                            </p>
                                        </div>
                                        <span className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium border flex-shrink-0 ${cfg.color}`}>
                                            <Icon className="w-3 h-3" />
                                            {cfg.label}
                                        </span>
                                    </div>
                                    {req.status === 'rejected' && req.review_notes && (
                                        <div className="flex items-start gap-2 p-2.5 bg-red-50 rounded-lg border border-red-100">
                                            <AlertCircle className="w-3.5 h-3.5 text-red-500 flex-shrink-0 mt-0.5" />
                                            <div>
                                                <p className="text-xs font-medium text-red-700">{t('parentDashboard.rejection_reason')}</p>
                                                <p className="text-xs text-gray-700 mt-0.5">{req.review_notes}</p>
                                            </div>
                                        </div>
                                    )}
                                    {req.status === 'approved' && (
                                        <div className="flex items-center gap-1.5 text-xs text-green-700">
                                            <Check className="w-3.5 h-3.5" />
                                            {t('parentDashboard.enrolled_success')}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Ausencias activas */}
            {activeAbsences.length > 0 && (
                <div className="card p-0 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                        <h2 className="font-semibold text-gray-900 text-sm flex items-center gap-2">
                            <CalendarOff className="w-4 h-4 text-purple-500" />
                            {t('parentDashboard.notified_absences')}
                        </h2>
                        <span className="text-xs text-purple-600 font-medium">
                            {activeAbsences.length} {activeAbsences.length > 1 ? t('parentDashboard.active_plural') : t('parentDashboard.active_singular')}
                        </span>
                    </div>
                    <div className="divide-y divide-gray-50">
                        {activeAbsences.map(n => (
                            <div key={n.id} className="flex items-center justify-between px-4 py-2.5">
                                <div>
                                    <p className="text-sm font-medium text-gray-900">
                                        {n.start_date === n.end_date
                                            ? new Date(n.start_date + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' })
                                            : `${new Date(n.start_date + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' })} – ${new Date(n.end_date + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`
                                        }
                                    </p>
                                    <p className="text-xs text-gray-500">{n.reason || t('parentDashboard.no_reason')}</p>
                                </div>
                                <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-xs font-medium">{t('parentDashboard.status_active')}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Contacto campamento */}
            <div className="card p-0 overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100">
                    <h2 className="font-semibold text-gray-900 text-sm">{t('parentDashboard.contact_title')}</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-y sm:divide-y-0 divide-gray-100">
                    <a href="tel:+34626920211" className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
                        <Phone className="w-4 h-4 text-gray-400 flex-shrink-0" />
                        <div>
                            <p className="text-xs text-gray-500">{t('parentDashboard.phone')}</p>
                            <p className="text-sm font-medium text-gray-900">626 92 02 11</p>
                        </div>
                    </a>
                    <a href="mailto:support@elnasdepinotxo.net" className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
                        <Mail className="w-4 h-4 text-gray-400 flex-shrink-0" />
                        <div>
                            <p className="text-xs text-gray-500">{t('parentDashboard.email')}</p>
                            <p className="text-sm font-medium text-gray-900 break-all">support@elnasdepinotxo.net</p>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    );
}
