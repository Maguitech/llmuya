import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { AssignStaffModal } from '../../components/staff/AssignStaffModal';
import { confirmDialog, toast } from '../../components/ui/feedback';
import {
    Users,
    Plus,
    Search,
    Edit,
    Trash2,
    Mail,
    Phone,
    Shield,
    CheckCircle,
    XCircle,
    Calendar,
    Building2,
    MoreVertical,
    Send,
    KeyRound,
    Loader2,
} from 'lucide-react';
import type { UserRole } from '../../types';

const ROLE_LABELS: Record<string, string> = {
    super_admin: 'Super Admin',
    admin: 'Administrador',
    coordinator: 'Coordinador',
    monitor: 'Monitor',
    kitchen_staff: 'Cocina',
    driver: 'Transporte',
    medical_staff: 'Sanitario',
    viewer: 'Observador',
};

const ROLE_BADGE: Record<string, string> = {
    super_admin: 'bg-purple-100 text-purple-700',
    admin: 'bg-purple-100 text-purple-700',
    coordinator: 'bg-blue-100 text-blue-700',
    monitor: 'bg-green-100 text-green-700',
    kitchen_staff: 'bg-orange-100 text-orange-700',
    driver: 'bg-yellow-100 text-yellow-700',
    medical_staff: 'bg-red-100 text-red-700',
    viewer: 'bg-gray-100 text-gray-600',
};

export function StaffListPage() {
    const { staff, deleteStaff } = useDataStore();
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
    const [staffToAssign, setStaffToAssign] = useState<string | null>(null);
    const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
    const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
    const [emailActionLoading, setEmailActionLoading] = useState<string | null>(null);
    const [emailActionFeedback, setEmailActionFeedback] = useState<Record<string, { ok: boolean; msg: string }>>({});
    const menuRef = useRef<HTMLDivElement>(null);

    // Close dropdown when clicking outside or scrolling
    useEffect(() => {
        const close = () => setActiveMenuId(null);
        const handler = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) close();
        };
        document.addEventListener('mousedown', handler);
        document.addEventListener('scroll', close, true);
        return () => {
            document.removeEventListener('mousedown', handler);
            document.removeEventListener('scroll', close, true);
        };
    }, []);

    const openMenu = (staffId: string, btnEl: HTMLButtonElement) => {
        const rect = btnEl.getBoundingClientRect();
        setMenuPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
        setActiveMenuId(staffId);
    };

    const filteredStaff = staff.filter(member => {
        const matchesSearch =
            member.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            member.email?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesRole = roleFilter === 'all' || member.role === roleFilter;
        return matchesSearch && matchesRole;
    });

    const handleDelete = async (id: string) => {
        const ok = await confirmDialog({
            title: '¿Eliminar este usuario?',
            message: 'Se eliminará el miembro del personal y sus asignaciones.',
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        const { error } = await supabase.from('staff').delete().eq('id', id);
        if (error) { toast.error('Error al eliminar: ' + error.message); return; }
        deleteStaff(id);
        toast.success('Usuario eliminado');
    };

    const setFeedback = (staffId: string, ok: boolean, msg: string) => {
        setEmailActionFeedback(prev => ({ ...prev, [staffId]: { ok, msg } }));
        setTimeout(() => setEmailActionFeedback(prev => { const n = { ...prev }; delete n[staffId]; return n; }), 4000);
    };

    const handleResendInvite = async (member: typeof staff[0]) => {
        if (!member.email) return;
        setEmailActionLoading(member.id);
        setActiveMenuId(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error('No hay sesión activa');
            const res = await fetch(
                `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invite-user`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${session.access_token}`,
                    },
                    body: JSON.stringify({
                        email: member.email,
                        role: member.role,
                        full_name: member.full_name,
                        first_name: member.first_name,
                        last_name: member.last_name,
                        phone: member.phone,
                        organization_id: member.organization_id,
                    }),
                }
            );
            const result = await res.json();
            if (!result.success) throw new Error(result.error);
            setFeedback(member.id, true, 'Invitación reenviada');
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error desconocido';
            // Supabase returns "User already registered" when the user has confirmed
            const hint = msg.toLowerCase().includes('already registered')
                ? 'El usuario ya tiene cuenta activa. Usa "Resetear contraseña" en su lugar.'
                : msg;
            setFeedback(member.id, false, hint);
        } finally {
            setEmailActionLoading(null);
        }
    };

    const handleResetPassword = async (member: typeof staff[0]) => {
        if (!member.email) return;
        setEmailActionLoading(member.id);
        setActiveMenuId(null);
        try {
            const appUrl = import.meta.env.VITE_APP_URL ?? window.location.origin;
            const { error } = await supabase.auth.resetPasswordForEmail(member.email, {
                redirectTo: `${appUrl}/accept-invite`,
            });
            if (error) throw error;
            setFeedback(member.id, true, 'Email de reset enviado');
        } catch (err) {
            setFeedback(member.id, false, err instanceof Error ? err.message : 'Error al enviar');
        } finally {
            setEmailActionLoading(null);
        }
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Personal y Monitores</h1>
                    <p className="text-gray-500">{staff.length} miembros del equipo</p>
                </div>
                <Link to="/admin/staff/new" className="btn-primary inline-flex items-center gap-2">
                    <Plus className="w-5 h-5" />
                    Nuevo Personal
                </Link>
            </div>

            {/* Filters */}
            <div className="card p-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por nombre o email..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="input pl-10"
                    />
                </div>
                <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as UserRole | 'all')}
                    className="input w-full sm:w-48"
                >
                    <option value="all">Todos los roles</option>
                    <option value="monitor">Monitores</option>
                    <option value="coordinator">Coordinadores</option>
                    <option value="admin">Administradores</option>
                    <option value="kitchen_staff">Cocina</option>
                    <option value="driver">Transporte</option>
                    <option value="medical_staff">Sanitario</option>
                </select>
            </div>

            {/* Staff list */}
            {filteredStaff.length === 0 ? (
                <div className="card py-12 text-center text-gray-500">
                    <Users className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                    <p>No se encontraron miembros del personal</p>
                </div>
            ) : (
                <div className="card divide-y divide-gray-100 p-0 overflow-hidden">
                    {filteredStaff.map((member) => {
                        return (
                            <div key={member.id} className="relative px-6 py-4 hover:bg-gray-50 transition-colors">
                                {/* Main info row */}
                                <div className="flex items-center gap-4">

                                    {/* Avatar */}
                                    <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden">
                                        {member.photo_url ? (
                                            <img src={member.photo_url} alt={member.full_name} className="w-full h-full object-cover" />
                                        ) : (
                                            <span className="text-sm font-bold text-gray-500">
                                                {member.full_name.charAt(0).toUpperCase()}
                                            </span>
                                        )}
                                    </div>

                                    {/* Name + role */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className="font-semibold text-gray-900 truncate">{member.full_name}</p>
                                            <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${ROLE_BADGE[member.role] ?? 'bg-gray-100 text-gray-600'}`}>
                                                {ROLE_LABELS[member.role] ?? member.role}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Contact */}
                                    <div className="hidden md:flex flex-col gap-1 w-52 flex-shrink-0">
                                        {member.email && (
                                            <p className="text-sm text-gray-500 flex items-center gap-1.5 truncate">
                                                <Mail className="w-3.5 h-3.5 flex-shrink-0" />
                                                {member.email}
                                            </p>
                                        )}
                                        {member.phone && (
                                            <p className="text-sm text-gray-500 flex items-center gap-1.5">
                                                <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                                                {member.phone}
                                            </p>
                                        )}
                                    </div>

                                    {/* Certifications */}
                                    {member.certifications && member.certifications.length > 0 && (
                                        <div className="hidden lg:flex items-center gap-1.5 text-sm text-gray-500 w-36 flex-shrink-0">
                                            <Shield className="w-4 h-4 text-gray-400" />
                                            {member.certifications.length} certificacion{member.certifications.length !== 1 ? 'es' : ''}
                                        </div>
                                    )}

                                    {/* Status */}
                                    <div className={`hidden sm:flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${
                                        member.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                                    }`}>
                                        {member.is_active ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                                        {member.is_active ? 'Activo' : 'Inactivo'}
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        <button
                                            onClick={() => setStaffToAssign(member.id)}
                                            className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                            title="Asignar a centro"
                                        >
                                            <Building2 className="w-4 h-4" />
                                        </button>
                                        <Link
                                            to={`/admin/staff/availability/${member.id}`}
                                            className="p-2 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                            title="Ver disponibilidad"
                                        >
                                            <Calendar className="w-4 h-4" />
                                        </Link>
                                        <Link
                                            to={`/admin/staff/${member.id}`}
                                            className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                            title="Editar"
                                        >
                                            <Edit className="w-4 h-4" />
                                        </Link>

                                        {/* More options trigger */}
                                        {emailActionLoading === member.id ? (
                                            <span className="p-2 flex items-center">
                                                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                                            </span>
                                        ) : (
                                            <button
                                                onClick={(e) => activeMenuId === member.id
                                                    ? setActiveMenuId(null)
                                                    : openMenu(member.id, e.currentTarget)
                                                }
                                                className={`p-2 rounded-lg transition-colors ${
                                                    activeMenuId === member.id
                                                        ? 'bg-gray-100 text-gray-700'
                                                        : 'text-gray-400 hover:text-gray-700 hover:bg-gray-100'
                                                }`}
                                                title="Más opciones"
                                            >
                                                <MoreVertical className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>

                                    {/* Email action feedback toast (fixed, top-right) */}
                                    {emailActionFeedback[member.id] && (
                                        <div className={`fixed top-4 right-4 z-[200] text-sm px-4 py-2.5 rounded-xl border font-medium shadow-lg animate-fadeIn ${
                                            emailActionFeedback[member.id].ok
                                                ? 'bg-green-50 border-green-200 text-green-700'
                                                : 'bg-red-50 border-red-200 text-red-700'
                                        }`}>
                                            {emailActionFeedback[member.id].msg}
                                        </div>
                                    )}
                                </div>

                            </div>
                        );
                    })}
                </div>
            )}

            {/* Fixed dropdown — rendered outside overflow-hidden card */}
            {activeMenuId && menuPos && (() => {
                const activeMember = staff.find(s => s.id === activeMenuId);
                if (!activeMember) return null;
                return (
                    <div
                        ref={menuRef}
                        style={{ position: 'fixed', top: menuPos.top, right: menuPos.right }}
                        className="z-[100] bg-white border border-gray-200 rounded-xl shadow-xl py-1 min-w-[220px] animate-fadeIn"
                    >
                        {activeMember.email && (
                            <>
                                <button
                                    onClick={() => handleResendInvite(activeMember)}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors text-left"
                                >
                                    <Send className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                                    <div>
                                        <p className="font-medium">Reenviar invitación</p>
                                        <p className="text-xs text-gray-400">Para cuentas sin confirmar</p>
                                    </div>
                                </button>
                                <button
                                    onClick={() => handleResetPassword(activeMember)}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 hover:text-amber-700 transition-colors text-left"
                                >
                                    <KeyRound className="w-4 h-4 text-amber-400 flex-shrink-0" />
                                    <div>
                                        <p className="font-medium">Resetear contraseña</p>
                                        <p className="text-xs text-gray-400">Envía email de cambio</p>
                                    </div>
                                </button>
                                <div className="h-px bg-gray-100 my-1" />
                            </>
                        )}
                        <button
                            onClick={() => { setActiveMenuId(null); handleDelete(activeMember.id); }}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors text-left"
                        >
                            <Trash2 className="w-4 h-4 flex-shrink-0" />
                            <span className="font-medium">Eliminar</span>
                        </button>
                    </div>
                );
            })()}

            {staffToAssign && (
                <AssignStaffModal
                    staffId={staffToAssign}
                    onClose={() => setStaffToAssign(null)}
                />
            )}
        </div>
    );
}
