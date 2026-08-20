import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import {
    Bell,
    X,
    AlertTriangle,
    MessageSquare,
    ClipboardList,
    Info,
    CheckCheck,
    Loader2,
} from 'lucide-react';

interface AppNotification {
    id: string;
    title: string;
    body: string;
    action_url: string | null;
    channel: string;
    status: string;
    created_at: string;
    read_at: string | null;
    related_incident_id: string | null;
    related_alert_id: string | null;
    related_communication_id: string | null;
}

function getNotificationIcon(notif: AppNotification) {
    if (notif.related_incident_id) return <ClipboardList className="w-4 h-4 text-red-500" />;
    if (notif.related_alert_id) return <AlertTriangle className="w-4 h-4 text-amber-500" />;
    if (notif.related_communication_id) return <MessageSquare className="w-4 h-4 text-blue-500" />;
    return <Info className="w-4 h-4 text-gray-400" />;
}

function relativeTime(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'ahora';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
}

export function NotificationBell() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState<AppNotification[]>([]);
    const [isOpen, setIsOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const unreadCount = notifications.filter((n) => !n.read_at).length;

    // ── Load notifications ────────────────────────────────────────────────────
    useEffect(() => {
        if (!user?.id) return;

        const load = async () => {
            setIsLoading(true);
            const { data } = await supabase
                .from('notifications')
                .select('id, title, body, action_url, channel, status, created_at, read_at, related_incident_id, related_alert_id, related_communication_id')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false })
                .limit(25);
            setNotifications((data as AppNotification[]) ?? []);
            setIsLoading(false);
        };

        load();

        // Real-time: new notifications appear instantly
        const channel = supabase
            .channel(`notifications:${user.id}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'notifications',
                    filter: `user_id=eq.${user.id}`,
                },
                (payload) => {
                    setNotifications((prev) => [payload.new as AppNotification, ...prev.slice(0, 24)]);
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'notifications',
                    filter: `user_id=eq.${user.id}`,
                },
                (payload) => {
                    setNotifications((prev) =>
                        prev.map((n) => (n.id === payload.new.id ? (payload.new as AppNotification) : n))
                    );
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [user?.id]);

    // Close dropdown on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    // ── Mark as read ──────────────────────────────────────────────────────────
    const markAsRead = async (notif: AppNotification) => {
        if (notif.read_at) return;
        await supabase
            .from('notifications')
            .update({ read_at: new Date().toISOString(), status: 'read' })
            .eq('id', notif.id);

        setNotifications((prev) =>
            prev.map((n) =>
                n.id === notif.id ? { ...n, read_at: new Date().toISOString(), status: 'read' } : n
            )
        );
    };

    const markAllAsRead = async () => {
        if (!user?.id) return;
        const now = new Date().toISOString();
        await supabase
            .from('notifications')
            .update({ read_at: now, status: 'read' })
            .eq('user_id', user.id)
            .is('read_at', null);

        setNotifications((prev) =>
            prev.map((n) => (!n.read_at ? { ...n, read_at: now, status: 'read' } : n))
        );
    };

    const handleNotificationClick = async (notif: AppNotification) => {
        await markAsRead(notif);
        setIsOpen(false);
        if (notif.action_url) {
            navigate(notif.action_url);
        }
    };

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <div className="relative" ref={dropdownRef}>
            {/* Bell button */}
            <button
                onClick={() => setIsOpen((v) => !v)}
                className="relative p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                aria-label="Notificaciones"
            >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center rounded-full">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>

            {/* Dropdown */}
            {isOpen && (
                <div className="fixed inset-x-2 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 bg-white rounded-xl shadow-xl border border-gray-200 z-50 animate-fadeIn overflow-hidden">
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                        <h3 className="font-semibold text-gray-900">
                            Notificaciones
                            {unreadCount > 0 && (
                                <span className="ml-2 text-xs text-gray-500 font-normal">
                                    {unreadCount} sin leer
                                </span>
                            )}
                        </h3>
                        <div className="flex items-center gap-2">
                            {unreadCount > 0 && (
                                <button
                                    onClick={markAllAsRead}
                                    className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1"
                                    title="Marcar todas como leídas"
                                >
                                    <CheckCheck className="w-3.5 h-3.5" />
                                    Todo leído
                                </button>
                            )}
                            <button
                                onClick={() => setIsOpen(false)}
                                className="p-1 hover:bg-gray-100 rounded text-gray-400"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* List */}
                    <div className="max-h-[60vh] sm:max-h-[420px] overflow-y-auto">
                        {isLoading ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
                            </div>
                        ) : notifications.length === 0 ? (
                            <div className="text-center py-12 text-gray-400">
                                <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
                                <p className="text-sm">Sin notificaciones</p>
                            </div>
                        ) : (
                            notifications.map((notif) => (
                                <button
                                    key={notif.id}
                                    onClick={() => handleNotificationClick(notif)}
                                    className={`w-full flex items-start gap-3 px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 text-left ${
                                        !notif.read_at ? 'bg-blue-50/40' : ''
                                    }`}
                                >
                                    {/* Icon */}
                                    <div className="mt-0.5 flex-shrink-0 w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                                        {getNotificationIcon(notif)}
                                    </div>

                                    {/* Content */}
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-sm leading-snug truncate ${!notif.read_at ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                                            {notif.title}
                                        </p>
                                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                                            {notif.body}
                                        </p>
                                    </div>

                                    {/* Time + unread dot */}
                                    <div className="flex-shrink-0 flex flex-col items-end gap-1 ml-2">
                                        <span className="text-[10px] text-gray-400">
                                            {relativeTime(notif.created_at)}
                                        </span>
                                        {!notif.read_at && (
                                            <span className="w-2 h-2 rounded-full bg-blue-500" />
                                        )}
                                    </div>
                                </button>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
