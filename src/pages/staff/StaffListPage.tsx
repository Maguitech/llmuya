import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Plus,
    Search,
    UserCog,
    Mail,
    Phone,
    ShieldCheck,
    ShieldAlert,
    Send,
    Loader2,
    Check,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import type { UserRole, Staff } from '../../types';

const ROLE_LABEL: Record<string, string> = {
    super_admin: 'Superadministrador',
    admin: 'Administrador',
    coordinator: 'Coordinador',
    monitor: 'Monitor',
    kitchen_staff: 'Cocina',
    driver: 'Conductor',
    viewer: 'Solo lectura',
    parent: 'Familia',
};

const ROLE_STYLE: Record<string, string> = {
    super_admin: 'bg-purple-50 text-purple-700',
    admin: 'bg-purple-50 text-purple-700',
    coordinator: 'bg-blue-50 text-blue-700',
    monitor: 'bg-teal-50 text-teal-700',
    kitchen_staff: 'bg-amber-50 text-amber-700',
    driver: 'bg-slate-100 text-slate-700',
};

/**
 * Equipo de Llumya. Además de la ficha, gestiona el acceso a la aplicación:
 * una persona en `staff` no puede entrar hasta que se la invita, momento en
 * que se le crea el usuario y se le manda el correo para poner contraseña.
 */
export function StaffListPage() {
    const staff = useDataStore((s) => s.staff);
    const updateStaff = useDataStore((s) => s.updateStaff);
    const staffAssignments = useDataStore((s) => s.staffAssignments);

    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
    const [showInactive, setShowInactive] = useState(false);
    const [inviting, setInviting] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return staff
            .filter((s) => showInactive || s.is_active)
            .filter((s) => roleFilter === 'all' || s.role === roleFilter)
            .filter(
                (s) =>
                    !q ||
                    s.full_name.toLowerCase().includes(q) ||
                    (s.email ?? '').toLowerCase().includes(q)
            )
            .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
    }, [staff, search, roleFilter, showInactive]);

    const groupsOf = useMemo(() => {
        const map = new Map<string, number>();
        for (const a of staffAssignments) {
            map.set(a.staff_id, (map.get(a.staff_id) ?? 0) + 1);
        }
        return map;
    }, [staffAssignments]);

    async function invite(member: Staff) {
        if (!member.email) {
            setError(`${member.full_name} no tiene correo. Añádelo en su ficha primero.`);
            return;
        }
        setInviting(member.id);
        setError(null);
        setNotice(null);
        try {
            const { data, error: fnError } = await supabase.functions.invoke('invite-staff', {
                body: { staff_id: member.id },
            });
            if (fnError) throw fnError;
            if (data?.error) throw new Error(data.error);

            if (data?.already_invited) {
                setNotice(`${member.full_name} ya tenía acceso.`);
            } else if (data?.email_sent) {
                setNotice(`Invitación enviada a ${member.email}.`);
            } else {
                // El acceso existe pero el correo no salió: se ofrece el enlace.
                setNotice(
                    `Acceso creado, pero el correo no se envió (${data?.message ?? 'motivo desconocido'}). ` +
                        `Enlace para pasarle a mano: ${data?.invite_link ?? '—'}`
                );
            }
            // Refrescamos su user_id para que el chip pase a «Con acceso».
            const { data: fresh } = await supabase
                .from('staff')
                .select('*')
                .eq('id', member.id)
                .single();
            if (fresh) updateStaff(member.id, fresh as Staff);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al enviar la invitación');
        } finally {
            setInviting(null);
        }
    }

    const withoutAccess = staff.filter((s) => s.is_active && !s.user_id).length;

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Equipo</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        {staff.filter((s) => s.is_active).length} activos
                        {withoutAccess > 0 && ` · ${withoutAccess} sin acceso`}
                    </p>
                </div>
                <Link to="/app/staff/new" className="btn-primary flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Nueva persona
                </Link>
            </header>

            <div className="card flex flex-wrap items-center gap-4">
                <div className="relative w-full sm:flex-1 sm:min-w-56">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        className="input pl-10"
                        placeholder="Buscar por nombre o correo…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <select
                    className="input w-auto"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as UserRole | 'all')}
                >
                    <option value="all">Todos los roles</option>
                    <option value="coordinator">Coordinadores</option>
                    <option value="monitor">Monitores</option>
                    <option value="admin">Administradores</option>
                    <option value="kitchen_staff">Cocina</option>
                    <option value="driver">Conductores</option>
                </select>
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={showInactive}
                        onChange={(e) => setShowInactive(e.target.checked)}
                    />
                    Mostrar bajas
                </label>
            </div>

            {notice && (
                <div className="rounded-lg bg-teal-50 border border-teal-200 p-3 text-sm text-teal-800 break-words">
                    {notice}
                </div>
            )}
            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {filtered.length === 0 ? (
                <div className="card text-center py-12">
                    <UserCog className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                        {staff.length === 0
                            ? 'Aún no hay nadie en el equipo.'
                            : 'Nadie coincide con el filtro.'}
                    </p>
                    {staff.length === 0 && (
                        <>
                            <p className="text-sm text-gray-400 mt-1">
                                Sin monitores dados de alta nadie puede pasar lista.
                            </p>
                            <Link to="/app/staff/new" className="btn-primary inline-flex mt-4">
                                Dar de alta al primero
                            </Link>
                        </>
                    )}
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filtered.map((member) => {
                        const groups = groupsOf.get(member.id) ?? 0;
                        return (
                            <article
                                key={member.id}
                                className={`card ${member.is_active ? '' : 'opacity-60'}`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <Link
                                        to={`/app/staff/${member.id}`}
                                        className="font-semibold text-gray-900 hover:underline"
                                    >
                                        {member.full_name}
                                    </Link>
                                    <span
                                        className={`chip shrink-0 ${ROLE_STYLE[member.role] ?? 'bg-gray-100 text-gray-600'}`}
                                    >
                                        {ROLE_LABEL[member.role] ?? member.role}
                                    </span>
                                </div>

                                <dl className="mt-3 space-y-1 text-sm text-gray-600">
                                    {member.email && (
                                        <div className="flex items-center gap-2 min-w-0">
                                            <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                            <span className="truncate">{member.email}</span>
                                        </div>
                                    )}
                                    {member.phone && (
                                        <div className="flex items-center gap-2">
                                            <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                            {member.phone}
                                        </div>
                                    )}
                                </dl>

                                <div className="flex flex-wrap items-center gap-2 mt-3">
                                    {groups > 0 && (
                                        <span className="chip bg-gray-100 text-gray-600">
                                            {groups} grupo{groups === 1 ? '' : 's'}
                                        </span>
                                    )}
                                    {/* El certificado de delitos sexuales es obligatorio
                                        para trabajar con menores. */}
                                    {member.sex_offender_certificate_date ? (
                                        <span className="chip bg-teal-50 text-teal-700 gap-1">
                                            <ShieldCheck className="w-3 h-3" />
                                            Certificado
                                        </span>
                                    ) : (
                                        <span
                                            className="chip bg-amber-50 text-amber-700 gap-1"
                                            title="Falta el certificado de delitos de naturaleza sexual"
                                        >
                                            <ShieldAlert className="w-3 h-3" />
                                            Sin certificado
                                        </span>
                                    )}
                                </div>

                                <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between gap-2">
                                    {member.user_id ? (
                                        <span className="chip bg-teal-50 text-teal-700 gap-1">
                                            <Check className="w-3 h-3" />
                                            Con acceso
                                        </span>
                                    ) : (
                                        <span className="chip bg-gray-100 text-gray-500">
                                            Sin acceso
                                        </span>
                                    )}
                                    {!member.user_id && member.is_active && (
                                        <button
                                            className="btn-secondary text-sm flex items-center gap-1.5"
                                            disabled={inviting !== null}
                                            onClick={() => invite(member)}
                                        >
                                            {inviting === member.id ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Send className="w-3.5 h-3.5" />
                                            )}
                                            Invitar
                                        </button>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
