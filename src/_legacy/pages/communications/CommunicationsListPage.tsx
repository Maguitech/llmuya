import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
    MessageSquare, Send, Inbox, Search, Plus, Star,
    Trash2, Reply, MailOpen, ChevronDown, ChevronUp,
} from 'lucide-react';
import type { Communication, CommunicationType } from '../../types';

const TYPE_LABELS: Record<CommunicationType, string> = {
    absence_notification: 'Ausencia',
    late_notification: 'Retraso',
    early_pickup: 'Recogida',
    message: 'Mensaje',
    meal_change: 'Menú',
    authorization_update: 'Autorización',
    incident_notification: 'Incidencia',
    payment_reminder: 'Pago',
    document_request: 'Documento',
    schedule_change: 'Horario',
    activity_update: 'Actividad',
    general_announcement: 'Anuncio',
};

const TYPE_COLORS: Partial<Record<CommunicationType, string>> = {
    absence_notification: 'bg-orange-100 text-orange-700',
    incident_notification: 'bg-red-100 text-red-700',
    general_announcement: 'bg-purple-100 text-purple-700',
    payment_reminder: 'bg-yellow-100 text-yellow-700',
    message: 'bg-blue-100 text-blue-700',
};

export function CommunicationsListPage() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { communications, updateCommunication, removeCommunication, staff, families, portalSettings } = useDataStore();

    if (user?.role === 'parent' && !portalSettings.communications_enabled) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                    <MessageSquare className="w-8 h-8 text-gray-400" />
                </div>
                <h2 className="text-lg font-semibold text-gray-700 mb-1">Función no disponible</h2>
                <p className="text-sm text-gray-500 mb-4">Las comunicaciones están desactivadas en este momento.</p>
                <button onClick={() => navigate('/')} className="btn-secondary text-sm">Volver al inicio</button>
            </div>
        );
    }

    const [view, setView] = useState<'inbox' | 'sent'>('inbox');
    const [searchTerm, setSearchTerm] = useState('');
    const [filterType, setFilterType] = useState('');
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [starred, setStarred] = useState<Set<string>>(new Set());
    const [expanded, setExpanded] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const ADMIN_ROLES = ['admin', 'super_admin', 'coordinator', 'monitor'];

    const filtered = communications.filter(comm => {
        if (!user) return false;
        const isInbox = view === 'inbox' && (
            comm.to_user_id === user.id ||
            (comm.direction === 'system_to_staff' && ADMIN_ROLES.includes(user.role)) ||
            (user.role !== 'parent' && comm.direction === 'parent_to_staff') ||
            (user.role === 'parent' && comm.direction === 'staff_to_parent' && !comm.to_user_id)
        );
        const isSent = view === 'sent' && comm.from_user_id === user.id;
        if (!isInbox && !isSent) return false;
        const matchesSearch =
            comm.subject?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            comm.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
            comm.from_name?.toLowerCase().includes(searchTerm.toLowerCase());
        return matchesSearch && (!filterType || comm.type === filterType);
    }).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const unreadCount = communications.filter(c =>
        c.status !== 'read' && c.to_user_id === user?.id
    ).length;

    const allSelected = filtered.length > 0 && filtered.every(c => selected.has(c.id));

    const toggleSelectAll = () => {
        setSelected(allSelected ? new Set() : new Set(filtered.map(c => c.id)));
    };

    const toggleSelect = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setSelected(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const toggleStar = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setStarred(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const markAsRead = async (comm: Communication) => {
        if (comm.status === 'read' || view !== 'inbox') return;
        const patch = { status: 'read' as const, read_at: new Date().toISOString() };
        const { error } = await supabase.from('communications').update(patch).eq('id', comm.id);
        if (!error) updateCommunication(comm.id, patch);
    };

    const toggleExpand = (comm: Communication) => {
        setExpanded(prev => prev === comm.id ? null : comm.id);
        markAsRead(comm);
    };

    const handleDelete = async (ids: string[], e?: React.MouseEvent) => {
        e?.stopPropagation();
        setDeleting(true);
        try {
            const { error } = await supabase.from('communications').delete().in('id', ids);
            if (!error) {
                ids.forEach(id => removeCommunication(id));
                setSelected(new Set());
                if (ids.includes(expanded ?? '')) setExpanded(null);
            }
        } finally {
            setDeleting(false);
        }
    };

    const handleMarkSelectedRead = () => {
        selected.forEach(id => {
            const comm = communications.find(c => c.id === id);
            if (comm) markAsRead(comm);
        });
        setSelected(new Set());
    };

    const handleReply = (comm: Communication, e?: React.MouseEvent) => {
        e?.stopPropagation();
        navigate('/communications/new', { state: { replyTo: comm } });
    };

    const getContactName = (comm: Communication) => {
        if (view === 'inbox') return comm.from_name || 'Desconocido';
        if (comm.to_user_id) return staff.find(s => s.user_id === comm.to_user_id)?.full_name || 'Usuario';
        if (comm.to_family_id) return families.find(f => f.id === comm.to_family_id)?.primary_contact_name || 'Familia';
        return 'Todos';
    };

    const formatDate = (dateStr: string) => {
        const d = new Date(dateStr);
        const isToday = d.toDateString() === new Date().toDateString();
        return isToday
            ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
    };

    return (
        <div className="space-y-4 animate-fadeIn">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{t('communications.title')}</h1>
                    <p className="text-gray-500 text-sm">Gestión de mensajes y notificaciones</p>
                </div>
                <Link to="/communications/new" className="btn-primary inline-flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Redactar
                </Link>
            </div>

            <div className="card overflow-hidden p-0">
                {/* Toolbar */}
                <div className="flex items-center gap-3 px-4 py-2.5 border-b border-gray-200 bg-gray-50 flex-wrap">
                    <div className="flex gap-1">
                        <button
                            onClick={() => { setView('inbox'); setSelected(new Set()); setExpanded(null); }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                                view === 'inbox' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-200'
                            }`}
                        >
                            <Inbox className="w-4 h-4" />
                            Recibidos
                            {unreadCount > 0 && (
                                <span className={`text-xs font-bold rounded-full px-1.5 ${view === 'inbox' ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'}`}>
                                    {unreadCount}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => { setView('sent'); setSelected(new Set()); setExpanded(null); }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                                view === 'sent' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-200'
                            }`}
                        >
                            <Send className="w-4 h-4" />
                            Enviados
                        </button>
                    </div>

                    <div className="flex-1" />

                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Buscar..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            className="input pl-9 py-1.5 text-sm w-44"
                        />
                    </div>

                    <select
                        value={filterType}
                        onChange={e => setFilterType(e.target.value)}
                        className="input py-1.5 text-sm w-auto"
                    >
                        <option value="">Todos los tipos</option>
                        <option value="message">Mensaje</option>
                        <option value="absence_notification">Ausencia</option>
                        <option value="general_announcement">Anuncio</option>
                        <option value="incident_notification">Incidencia</option>
                        <option value="payment_reminder">Pago</option>
                    </select>
                </div>

                {/* Bulk action bar */}
                {selected.size > 0 && (
                    <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 border-b border-blue-200">
                        <span className="text-sm font-medium text-blue-700">
                            {selected.size} seleccionado{selected.size > 1 ? 's' : ''}
                        </span>
                        <div className="h-4 w-px bg-blue-300 mx-1" />
                        <button
                            onClick={() => handleDelete([...selected])}
                            disabled={deleting}
                            className="flex items-center gap-1.5 px-3 py-1 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                            Eliminar
                        </button>
                        {view === 'inbox' && (
                            <button
                                onClick={handleMarkSelectedRead}
                                className="flex items-center gap-1.5 px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                            >
                                <MailOpen className="w-3.5 h-3.5" />
                                Marcar como leído
                            </button>
                        )}
                    </div>
                )}

                {/* Column headers */}
                {filtered.length > 0 && (
                    <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-100 bg-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide">
                        <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={toggleSelectAll}
                            className="w-4 h-4 rounded border-gray-300"
                        />
                        <div className="w-5" />
                        <div className="w-36 flex-shrink-0">{view === 'inbox' ? 'De' : 'Para'}</div>
                        <div className="flex-1">Asunto</div>
                        <div className="w-24 text-center flex-shrink-0">Tipo</div>
                        <div className="w-20 text-right flex-shrink-0">Fecha</div>
                        <div className="w-20 flex-shrink-0" />
                    </div>
                )}

                {/* Rows */}
                {filtered.length === 0 ? (
                    <div className="text-center py-16">
                        <MessageSquare className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                        <p className="font-semibold text-gray-700">
                            {view === 'inbox' ? 'Bandeja de entrada vacía' : 'Sin mensajes enviados'}
                        </p>
                        <p className="text-sm text-gray-400 mt-1">
                            {searchTerm ? 'Sin resultados para tu búsqueda' : 'Los mensajes aparecerán aquí'}
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-gray-100">
                        {filtered.map(comm => {
                            const isUnread = comm.status !== 'read' && view === 'inbox';
                            const isSelected = selected.has(comm.id);
                            const isStarred = starred.has(comm.id);
                            const isExpanded = expanded === comm.id;

                            return (
                                <div
                                    key={comm.id}
                                    className={`group transition-colors ${
                                        isSelected ? 'bg-blue-50' :
                                        isUnread ? 'bg-blue-50/30' :
                                        'hover:bg-gray-50'
                                    }`}
                                >
                                    {/* Row */}
                                    <div
                                        className="flex items-center gap-2 px-4 py-2.5 cursor-pointer"
                                        onClick={() => toggleExpand(comm)}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => {}}
                                            onClick={e => toggleSelect(comm.id, e)}
                                            className="w-4 h-4 rounded border-gray-300 flex-shrink-0"
                                        />

                                        <button
                                            onClick={e => toggleStar(comm.id, e)}
                                            className={`w-5 flex-shrink-0 transition-colors ${isStarred ? 'text-yellow-400' : 'text-gray-200 group-hover:text-gray-300 hover:!text-yellow-400'}`}
                                        >
                                            <Star className="w-4 h-4" fill={isStarred ? 'currentColor' : 'none'} />
                                        </button>

                                        <div className={`w-36 flex-shrink-0 text-sm truncate ${isUnread ? 'font-bold text-gray-900' : 'text-gray-600'}`}>
                                            {getContactName(comm)}
                                        </div>

                                        <div className="flex-1 min-w-0 flex items-baseline gap-2">
                                            <span className={`text-sm truncate flex-shrink-0 ${isUnread ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                                                {comm.subject || '(Sin asunto)'}
                                            </span>
                                            {!isExpanded && (
                                                <span className="text-sm text-gray-400 truncate hidden lg:block">
                                                    — {comm.message}
                                                </span>
                                            )}
                                        </div>

                                        <div className="w-24 flex-shrink-0 flex justify-center">
                                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${TYPE_COLORS[comm.type] ?? 'bg-gray-100 text-gray-600'}`}>
                                                {TYPE_LABELS[comm.type]}
                                            </span>
                                        </div>

                                        <div className={`w-20 flex-shrink-0 text-right text-sm ${isUnread ? 'font-semibold text-gray-900' : 'text-gray-400'}`}>
                                            {formatDate(comm.created_at)}
                                        </div>

                                        <div className="w-20 flex-shrink-0 flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                            {view === 'inbox' && (
                                                <button
                                                    onClick={e => handleReply(comm, e)}
                                                    title="Responder"
                                                    className="p-1.5 rounded hover:bg-blue-100 text-gray-400 hover:text-blue-600 transition-colors"
                                                >
                                                    <Reply className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                            <button
                                                onClick={e => handleDelete([comm.id], e)}
                                                title="Eliminar"
                                                className="p-1.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                            <span className="text-gray-300 ml-0.5">
                                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Expanded message */}
                                    {isExpanded && (
                                        <div className="mx-4 mb-3 mt-0 px-4 py-4 bg-white border border-gray-200 rounded-lg shadow-sm">
                                            <div className="flex items-start justify-between mb-3 gap-4">
                                                <div className="text-xs text-gray-500 space-y-1">
                                                    <div>
                                                        <span className="font-medium text-gray-700">De: </span>
                                                        {comm.from_name || 'Desconocido'}
                                                    </div>
                                                    <div>
                                                        <span className="font-medium text-gray-700">Fecha: </span>
                                                        {new Date(comm.created_at).toLocaleString('es-ES')}
                                                    </div>
                                                    {comm.status === 'read' && comm.read_at && (
                                                        <div>
                                                            <span className="font-medium text-gray-700">Leído: </span>
                                                            {new Date(comm.read_at).toLocaleString('es-ES')}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                    {view === 'inbox' && (
                                                        <button
                                                            onClick={() => handleReply(comm)}
                                                            className="btn-secondary flex items-center gap-1.5 text-sm py-1.5"
                                                        >
                                                            <Reply className="w-4 h-4" />
                                                            Responder
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={e => handleDelete([comm.id], e)}
                                                        className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors border border-gray-200"
                                                        title="Eliminar"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                            <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">
                                                {comm.message}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
