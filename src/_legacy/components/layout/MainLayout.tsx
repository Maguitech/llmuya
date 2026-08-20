import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { NotificationBell } from '../notifications/NotificationBell';
import { NotificationPrompt } from '../notifications/NotificationPrompt';
import { FeedbackHost } from '../ui/feedback';
import type { Communication, DailyAttendance, AbsenceNotification, Alert, Incident } from '../../types';
import {
    Building2,
    LayoutDashboard,
    Users,
    UserCheck,
    ClipboardList,
    AlertTriangle,
    MessageSquare,
    Calendar,
    Settings,
    LogOut,
    Menu,
    X,
    ChevronDown,
    UserCircle,
    ListChecks,
    CalendarDays,
    ArrowRightLeft,
    FileSpreadsheet,
    LayoutGrid,
    Languages,
    FileText,
    Inbox,
    Mail,
    Receipt,
} from 'lucide-react';

interface NavItem {
    label: string;
    path: string;
    icon: ReactNode;
    roles: string[];
    /** Section header the item is grouped under; items without one render first. */
    section?: string;
}

export function MainLayout() {
    const { t, i18n } = useTranslation();
    const { user, sessionReady, isParent, signOut } = useAuth();
    const {
        communications,
        portalSettings, setPortalSettings,
        setCamps, setSeasons, setServices, setGroups, setStaff, setStaffAvailability, setWeeks,
        setStaffAssignments, setChildren, setEnrollments,
        setIncidents, setAlerts, setCommunications, setAbsenceNotifications, setAttendance,
        addCommunication, updateCommunication, removeCommunication,
        addIncident, updateIncident,
        addAttendance, updateAttendance,
        addAbsenceNotification, updateAbsenceNotification,
        addAlert, updateAlert,
        setBulkChildMedicalInfo,
    } = useDataStore();
    const location = useLocation();
    const navigate = useNavigate();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    // True only during the first data load of a fresh session (no persisted cache):
    // avoids pages rendering misleading zeros while the store is still empty.
    const [bootLoading, setBootLoading] = useState(false);

    const SEC_DAY = t('nav.sec_day', { defaultValue: 'Día a día' });
    const SEC_MANAGE = t('nav.sec_manage', { defaultValue: 'Gestión' });
    const SEC_ADMIN = t('nav.sec_admin', { defaultValue: 'Administración' });
    const SEC_FAMILY = t('nav.sec_family', { defaultValue: 'Familia' });

    const navItems: NavItem[] = useMemo(() => [
        { label: t('nav.dashboard'), path: '/', icon: <LayoutDashboard className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator', 'monitor', 'parent'] },

        // ── Día a día (operativa diaria) ──
        { section: SEC_DAY, label: t('nav.attendance'), path: '/attendance', icon: <UserCheck className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator', 'monitor'] },
        { section: SEC_DAY, label: t('nav.my_assignments'), path: '/my-assignments', icon: <CalendarDays className="w-5 h-5" />, roles: ['monitor'] },
        { section: SEC_DAY, label: t('nav.lists'), path: '/lists', icon: <ListChecks className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator', 'kitchen_staff', 'driver'] },
        { section: SEC_DAY, label: t('nav.incidents'), path: '/incidents', icon: <ClipboardList className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator', 'monitor'] },
        { section: SEC_DAY, label: t('nav.alerts'), path: '/alerts', icon: <AlertTriangle className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator'] },
        { section: SEC_DAY, label: t('nav.communications'), path: '/communications', icon: <MessageSquare className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator', 'monitor', 'parent'] },

        // ── Gestión (estructura y personas) ──
        { section: SEC_MANAGE, label: t('nav.children'), path: '/children', icon: <Users className="w-5 h-5" />, roles: ['admin', 'super_admin', 'coordinator'] },
        { section: SEC_MANAGE, label: t('nav.centers'), path: '/admin/camps', icon: <Building2 className="w-5 h-5" />, roles: ['super_admin', 'admin'] },
        { section: SEC_MANAGE, label: t('nav.staff'), path: '/admin/staff', icon: <UserCircle className="w-5 h-5" />, roles: ['admin', 'super_admin'] },
        { section: SEC_MANAGE, label: t('nav.planning'), path: '/admin/staff/planner', icon: <LayoutGrid className="w-5 h-5" />, roles: ['admin', 'super_admin'] },
        { section: SEC_MANAGE, label: t('nav.requests'), path: '/admin/enrollment-requests', icon: <ArrowRightLeft className="w-5 h-5" />, roles: ['admin', 'super_admin'] },

        // ── Administración (dinero, comunicación masiva, documentos, datos) ──
        { section: SEC_ADMIN, label: 'Facturación', path: '/admin/billing', icon: <Receipt className="w-5 h-5" />, roles: ['admin', 'super_admin'] },
        { section: SEC_ADMIN, label: t('nav.send_email'), path: '/communications/email', icon: <Mail className="w-5 h-5" />, roles: ['admin', 'super_admin'] },
        { section: SEC_ADMIN, label: t('nav.doc_templates'), path: '/admin/documents/templates', icon: <FileText className="w-5 h-5" />, roles: ['super_admin', 'admin'] },
        { section: SEC_ADMIN, label: t('nav.doc_submitted'), path: '/admin/documents/submitted', icon: <Inbox className="w-5 h-5" />, roles: ['super_admin', 'admin'] },
        { section: SEC_ADMIN, label: t('nav.import_forms'), path: '/import/google-forms', icon: <FileSpreadsheet className="w-5 h-5" />, roles: ['admin', 'super_admin'] },
        { section: SEC_ADMIN, label: t('nav.settings'), path: '/admin/config/services', icon: <Settings className="w-5 h-5" />, roles: ['super_admin', 'admin'] },

        // ── Familia (portal de padres) ──
        { section: SEC_FAMILY, label: t('nav.my_children'), path: '/my-children', icon: <Users className="w-5 h-5" />, roles: ['parent'] },
        { section: SEC_FAMILY, label: t('nav.notify_absence'), path: '/notify-absence', icon: <Calendar className="w-5 h-5" />, roles: ['parent'] },
        { section: SEC_FAMILY, label: t('nav.documents'), path: '/documents', icon: <FileText className="w-5 h-5" />, roles: ['parent'] },
    ], [t]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Centralized data loader ───────────────────────────────────────────────
    // Runs once per session after auth is confirmed. Populates the store for all
    // pages. Each page still reads from the store; volatile pages (attendance)
    // add their own per-action Supabase calls on top of this baseline.
    useEffect(() => {
        if (!sessionReady || !user) return;

        const today = new Date().toISOString().split('T')[0];
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const orgId = user.organization_id;

        if (!isParent && orgId) {
            // Staff / admin — load all org data in parallel
            if (useDataStore.getState().children.length === 0) setBootLoading(true);
            Promise.allSettled([
                supabase.from('seasons').select('*').eq('organization_id', orgId),
                supabase.from('camps').select('*'),                           // RLS filters by org
                supabase.from('services').select('*').eq('organization_id', orgId),
                supabase.from('groups').select('*'),                          // RLS filters by org
                supabase.from('staff').select('*').eq('organization_id', orgId),
                supabase.from('staff_availability').select('*'),               // RLS filters by org
                supabase.from('weeks').select('*'),                            // RLS filters via camps→seasons
                supabase.from('staff_assignments').select('*'),                // RLS filters via staff→org
                supabase.from('incidents').select('*').eq('organization_id', orgId)
                    .gte('date', thirtyDaysAgo).order('date', { ascending: false }).limit(200),
                supabase.from('alerts').select('*').eq('organization_id', orgId)
                    .not('status', 'in', '(resolved,dismissed)').limit(200),
                supabase.from('communications').select('*').eq('organization_id', orgId)
                    .order('created_at', { ascending: false }).limit(100),
                supabase.from('absence_notifications').select('*').eq('is_active', true), // RLS
                supabase.from('daily_attendance').select('*').eq('date', today),           // RLS
                supabase.from('children').select('*').eq('organization_id', orgId).order('first_name', { ascending: true }),
                supabase.from('enrollments').select('*').eq('organization_id', orgId),
                supabase.from('organizations').select('portal_settings').eq('id', orgId).single(),
                supabase.from('child_medical_info').select('*'),                // RLS filters by org via children
            ]).then(([seas, cmp, svc, grp, stf, stfAvail, wks, staffAsgn, inc, alr, comm, abs, att, chld, enr, org, med]) => {
                if (seas.status === 'fulfilled' && seas.value.data) setSeasons(seas.value.data);
                if (cmp.status === 'fulfilled' && cmp.value.data) setCamps(cmp.value.data);
                if (svc.status === 'fulfilled' && svc.value.data) setServices(svc.value.data);
                if (grp.status === 'fulfilled' && grp.value.data) setGroups(grp.value.data);
                if (stf.status === 'fulfilled' && stf.value.data) setStaff(stf.value.data);
                if (stfAvail.status === 'fulfilled' && stfAvail.value.data) setStaffAvailability(stfAvail.value.data);
                if (wks.status === 'fulfilled' && wks.value.data) setWeeks(wks.value.data);
                if (staffAsgn.status === 'fulfilled' && staffAsgn.value.data) setStaffAssignments(staffAsgn.value.data);
                if (inc.status === 'fulfilled' && inc.value.data) setIncidents(inc.value.data);
                if (alr.status === 'fulfilled' && alr.value.data) setAlerts(alr.value.data);
                if (comm.status === 'fulfilled' && comm.value.data) setCommunications(comm.value.data);
                if (abs.status === 'fulfilled' && abs.value.data) setAbsenceNotifications(abs.value.data);
                if (att.status === 'fulfilled' && att.value.data) setAttendance(att.value.data);
                if (chld.status === 'fulfilled' && chld.value.data) setChildren(chld.value.data);
                if (enr.status === 'fulfilled' && enr.value.data) setEnrollments(enr.value.data);
                if (org.status === 'fulfilled' && org.value.data?.portal_settings) setPortalSettings(org.value.data.portal_settings);
                if (med.status === 'fulfilled' && med.value.data) setBulkChildMedicalInfo(med.value.data as import('../../types').ChildMedicalInfo[]);
            }).finally(() => setBootLoading(false));
        } else if (isParent && orgId) {
            // Parents — communications, absences, staff (messaging) and camps (child enrollment display)
            Promise.allSettled([
                supabase.from('communications').select('*')
                    .order('created_at', { ascending: false }).limit(50),
                supabase.from('absence_notifications').select('*').eq('is_active', true),
                supabase.from('staff').select('*').eq('organization_id', orgId),
                supabase.from('camps').select('*'),
                supabase.from('organizations').select('portal_settings').eq('id', orgId).single(),
            ]).then(([comm, abs, stf, cmp, org]) => {
                if (comm.status === 'fulfilled' && comm.value.data) setCommunications(comm.value.data);
                if (abs.status === 'fulfilled' && abs.value.data) setAbsenceNotifications(abs.value.data);
                if (stf.status === 'fulfilled' && stf.value.data) setStaff(stf.value.data);
                if (cmp.status === 'fulfilled' && cmp.value.data) setCamps(cmp.value.data);
                if (org.status === 'fulfilled' && org.value.data?.portal_settings) setPortalSettings(org.value.data.portal_settings);
            });
        }
    }, [sessionReady, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Realtime: communications ──────────────────────────────────────────────
    // Subscribes once per session. New/updated communications land in the store
    // instantly so CommunicationsListPage re-renders without a page reload.
    useEffect(() => {
        if (!sessionReady || !user?.id || !user?.organization_id) return;

        const channel = supabase
            .channel(`communications:org:${user.organization_id}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'communications',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => {
                    const existing = useDataStore.getState().communications.find(c => c.id === payload.new.id);
                    if (!existing) addCommunication(payload.new as Communication);
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'communications',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => {
                    updateCommunication(payload.new.id, payload.new as Partial<Communication>);
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'DELETE',
                    schema: 'public',
                    table: 'communications',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => {
                    if (payload.old?.id) removeCommunication(payload.old.id as string);
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [sessionReady, user?.id, user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Realtime: daily_attendance ────────────────────────────────────────────
    useEffect(() => {
        if (!sessionReady || !user?.id || !user?.organization_id) return;

        const channel = supabase
            .channel(`attendance:org:${user.organization_id}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'daily_attendance',
                },
                (payload) => {
                    const record = payload.new as DailyAttendance;
                    const exists = useDataStore.getState().attendance.some(a => a.id === record.id);
                    if (!exists) addAttendance(record);
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'daily_attendance',
                },
                (payload) => { updateAttendance(payload.new.id, payload.new as Partial<DailyAttendance>); }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [sessionReady, user?.id, user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Realtime: absence notifications ──────────────────────────────────────
    useEffect(() => {
        if (!sessionReady || !user?.id || !user?.organization_id) return;

        const channel = supabase
            .channel(`absences:org:${user.organization_id}`)
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'absence_notifications' },
                (payload) => {
                    const record = payload.new as AbsenceNotification;
                    const exists = useDataStore.getState().absenceNotifications.some(n => n.id === record.id);
                    if (!exists) addAbsenceNotification(record);
                }
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'absence_notifications' },
                (payload) => { updateAbsenceNotification(payload.new.id, payload.new as AbsenceNotification); }
            )
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [sessionReady, user?.id, user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Realtime: alerts ──────────────────────────────────────────────────────
    useEffect(() => {
        if (!sessionReady || !user?.id || !user?.organization_id) return;

        const channel = supabase
            .channel(`alerts:org:${user.organization_id}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'alerts',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => {
                    const record = payload.new as Alert;
                    const exists = useDataStore.getState().alerts.some(a => a.id === record.id);
                    if (!exists) addAlert(record);
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'alerts',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => { updateAlert(payload.new.id, payload.new as Alert); }
            )
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [sessionReady, user?.id, user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Realtime: portal settings ────────────────────────────────────────────
    useEffect(() => {
        if (!sessionReady || !user?.id || !user?.organization_id) return;

        const channel = supabase
            .channel(`org-settings:${user.organization_id}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'organizations',
                    filter: `id=eq.${user.organization_id}`,
                },
                (payload) => {
                    if (payload.new?.portal_settings) {
                        setPortalSettings(payload.new.portal_settings);
                    }
                }
            )
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [sessionReady, user?.id, user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Realtime: incidents ───────────────────────────────────────────────────
    useEffect(() => {
        if (!sessionReady || !user?.id || !user?.organization_id) return;

        const channel = supabase
            .channel(`incidents:org:${user.organization_id}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'incidents',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => { addIncident(payload.new as Incident); }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'incidents',
                    filter: `organization_id=eq.${user.organization_id}`,
                },
                (payload) => { updateIncident(payload.new.id, payload.new as Incident); }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [sessionReady, user?.id, user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    const unreadCount = communications.filter((comm: Communication) => {
        if (!user) return false;
        const isTarget = comm.to_user_id === user.id ||
            (comm.direction === 'system_to_staff' && ['admin', 'super_admin', 'coordinator', 'monitor'].includes(user.role)) ||
            (user.role !== 'parent' && comm.direction === 'parent_to_staff') ||
            (user.role === 'parent' && comm.direction === 'staff_to_parent' && !comm.to_user_id);
        return isTarget && comm.status !== 'read';
    }).length;

    const filteredNavItems = navItems.filter(item => {
        if (!user) return false;
        if (!item.roles.includes(user.role)) return false;
        // For parent role, hide nav items for disabled portal features
        if (user.role === 'parent') {
            if (item.path === '/communications' && !portalSettings.communications_enabled) return false;
        }
        return true;
    });

    const handleSignOut = async () => {
        await signOut();
        navigate('/login');
    };

    const getRoleBadgeColor = (role: string) => {
        switch (role) {
            case 'admin':
            case 'super_admin':
                return 'bg-purple-100 text-purple-700';
            case 'coordinator':
                return 'bg-blue-100 text-blue-700';
            case 'monitor':
                return 'bg-green-100 text-green-700';
            case 'parent':
                return 'bg-amber-100 text-amber-700';
            default:
                return 'bg-gray-100 text-gray-700';
        }
    };

    const getRoleLabel = (role: string) => {
        const key = `roles.${role}` as const;
        return t(key, { defaultValue: role });
    };

    return (
        <div className="min-h-screen bg-gray-50">
            {/* Mobile sidebar overlay */}
            {sidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-40 lg:hidden"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* Sidebar */}
            <aside className={`
        fixed top-0 left-0 z-50 h-dvh w-64 bg-white border-r border-gray-200
        flex flex-col
        transform transition-transform duration-200 ease-in-out
        lg:translate-x-0
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
                {/* Logo */}
                <div className="h-16 flex-shrink-0 flex items-center justify-between px-4 border-b border-gray-200">
                    <Link to="/" className="flex items-center gap-3">
                        <img src="/android-chrome-192x192.png" alt="NAS Manager" className="w-10 h-10 rounded-xl" />
                        <span className="font-bold text-xl text-gray-900">NAS Manager</span>
                    </Link>
                    <button
                        onClick={() => setSidebarOpen(false)}
                        className="lg:hidden p-2 text-gray-500 hover:text-gray-700"
                        aria-label="Cerrar menú"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Navigation */}
                <nav className="p-4 space-y-1 flex-1 overflow-y-auto min-h-0">
                    {filteredNavItems.map((item, idx) => {
                        const isActive = location.pathname === item.path;
                        const hasBadge = item.path === '/communications' && unreadCount > 0;
                        // Section header when this item starts a new group
                        const prev = filteredNavItems[idx - 1];
                        const showSection = item.section && item.section !== prev?.section;

                        return (
                            <div key={item.path}>
                                {showSection && (
                                    <p className="px-3 pt-4 pb-1 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                        {item.section}
                                    </p>
                                )}
                                <Link
                                    to={item.path}
                                    onClick={() => setSidebarOpen(false)}
                                    className={`
                  flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-all
                  ${isActive
                                            ? 'bg-blue-50 text-blue-700'
                                            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}
                `}
                                >
                                    <div className="flex items-center gap-3">
                                        {item.icon}
                                        {item.label}
                                    </div>
                                    {hasBadge && (
                                        <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                                            {unreadCount > 99 ? '99+' : unreadCount}
                                        </span>
                                    )}
                                </Link>
                            </div>
                        );
                    })}
                </nav>

                {/* User section at bottom */}
                <div className="flex-shrink-0 p-4 border-t border-gray-200 bg-white">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center">
                            {user?.avatar_url ? (
                                <img src={user.avatar_url} alt="" className="w-10 h-10 rounded-full" />
                            ) : (
                                <span className="text-gray-600 font-medium">
                                    {user?.full_name?.charAt(0) || 'U'}
                                </span>
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">
                                {user?.full_name}
                            </p>
                            <span className={`inline-block text-xs px-2 py-0.5 rounded-full ${getRoleBadgeColor(user?.role || '')}`}>
                                {getRoleLabel(user?.role || '')}
                            </span>
                        </div>
                    </div>
                </div>
            </aside>

            {/* Main content */}
            <div className="lg:pl-64">
                {/* Top header */}
                <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 sticky top-0 z-30">
                    <button
                        onClick={() => setSidebarOpen(true)}
                        className="lg:hidden p-2 text-gray-500 hover:text-gray-700"
                        aria-label="Abrir menú"
                    >
                        <Menu className="w-6 h-6" />
                    </button>

                    <div className="flex-1" />

                    <div className="flex items-center gap-3">
                        {/* Language toggle */}
                        <button
                            onClick={() => i18n.changeLanguage(i18n.language === 'es' ? 'ca' : 'es')}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                            title={i18n.language === 'es' ? t('language.switch_to_ca') : t('language.switch_to_es')}
                        >
                            <Languages className="w-4 h-4" />
                            <span>{i18n.language === 'es' ? 'CA' : 'ES'}</span>
                        </button>

                        {/* Notification bell — real-time from notifications table */}
                        <NotificationBell />

                        {/* User menu */}
                        <div className="relative">
                            <button
                                onClick={() => setUserMenuOpen(!userMenuOpen)}
                                className="flex items-center gap-2 p-2 hover:bg-gray-100 rounded-lg"
                            >
                                <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center">
                                    <span className="text-sm font-medium text-gray-600">
                                        {user?.full_name?.charAt(0) || 'U'}
                                    </span>
                                </div>
                                <ChevronDown className="w-4 h-4 text-gray-500" />
                            </button>

                            {userMenuOpen && (
                                <>
                                    <div
                                        className="fixed inset-0 z-10"
                                        onClick={() => setUserMenuOpen(false)}
                                    />
                                    <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg border border-gray-200 py-2 z-20 animate-slideIn">
                                        <div className="px-4 py-2 border-b border-gray-100">
                                            <p className="font-medium text-gray-900">{user?.full_name}</p>
                                            <p className="text-sm text-gray-500">{user?.email}</p>
                                        </div>
                                        <Link
                                            to="/settings"
                                            onClick={() => setUserMenuOpen(false)}
                                            className="flex items-center gap-3 px-4 py-2 text-gray-700 hover:bg-gray-50"
                                        >
                                            <Settings className="w-4 h-4" />
                                            {t('nav.settings')}
                                        </Link>
                                        <button
                                            onClick={handleSignOut}
                                            className="w-full flex items-center gap-3 px-4 py-2 text-red-600 hover:bg-red-50"
                                        >
                                            <LogOut className="w-4 h-4" />
                                            {t('nav.sign_out')}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </header>

                {/* Page content */}
                <main className="p-6">
                    {bootLoading ? (
                        <div className="flex flex-col items-center justify-center py-32 gap-4 animate-fadeIn">
                            <img src="/android-chrome-192x192.png" alt="" className="w-14 h-14 rounded-2xl animate-pulse" />
                            <div className="flex items-center gap-2 text-gray-500">
                                <span className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                                <span className="text-sm">{t('common.loading', { defaultValue: 'Cargando datos…' })}</span>
                            </div>
                        </div>
                    ) : (
                        <Outlet />
                    )}
                </main>

                {/* Push notification permission prompt */}
                <NotificationPrompt />

                {/* Global confirm dialog + toasts */}
                <FeedbackHost />
            </div>
        </div>
    );
}
