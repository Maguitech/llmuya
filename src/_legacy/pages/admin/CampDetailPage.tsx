import { useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useDataStore } from '../../stores/dataStore';
import { GroupEditor } from '../../components/camps/GroupEditor';
import { WeekEditor } from '../../components/camps/WeekEditor';
import { StaffPlanner } from '../staff/StaffPlannerPage';
import {
    ArrowLeft,
    Building2,
    Edit,
    Users,
    Calendar,
    Info,
    MapPin,
    CheckCircle,
    XCircle,
    UserCheck,
} from 'lucide-react';

type Tab = 'info' | 'groups' | 'weeks' | 'staff';

export function CampDetailPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { camps, groups, weeks, enrollments, staffAssignments } = useDataStore();
    const [activeTab, setActiveTab] = useState<Tab>('groups');

    const camp = useMemo(() => camps.find(c => c.id === id), [camps, id]);

    const campGroups = useMemo(() => groups.filter(g => g.camp_id === id), [groups, id]);
    const campWeeks = useMemo(() => weeks.filter(w => w.camp_id === id).sort((a, b) => a.week_number - b.week_number), [weeks, id]);
    const campEnrollments = useMemo(() => enrollments.filter(e => e.camp_id === id && e.status !== 'cancelled'), [enrollments, id]);

    // Staff assigned to this camp
    const campGroupIds = useMemo(() => new Set(campGroups.map(g => g.id)), [campGroups]);

    const totalStaffCount = useMemo(() => {
        const ids = new Set<string>();
        staffAssignments.filter(a => campGroupIds.has(a.group_id)).forEach(a => ids.add(a.staff_id));
        return ids.size;
    }, [staffAssignments, campGroupIds]);

    if (!camp || !id) {
        return (
            <div className="text-center py-16 text-gray-500">
                <Building2 className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p>Centro no encontrado.</p>
                <button onClick={() => navigate('/admin/camps')} className="mt-4 btn-secondary">
                    Volver
                </button>
            </div>
        );
    }

    const fmt = (d?: string) => d
        ? new Date(d).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })
        : '—';

    const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
        { key: 'info',   label: 'Información', icon: <Info className="w-4 h-4" /> },
        { key: 'groups', label: 'Grupos',       icon: <Users className="w-4 h-4" />,    count: campGroups.length },
        { key: 'weeks',  label: 'Semanas',      icon: <Calendar className="w-4 h-4" />, count: campWeeks.length },
        { key: 'staff',  label: 'Personal',     icon: <UserCheck className="w-4 h-4" />, count: totalStaffCount },
    ];

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/admin/camps')}
                    className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div className="flex-1 min-w-0">
                    <h1 className="text-2xl font-bold text-gray-900 truncate">{camp.name}</h1>
                    {camp.location && (
                        <p className="text-gray-500 flex items-center gap-1.5 text-sm mt-0.5">
                            <MapPin className="w-4 h-4" />
                            {camp.location}
                        </p>
                    )}
                </div>
                <Link to={`/admin/camps/${id}`} className="btn-secondary inline-flex items-center gap-2">
                    <Edit className="w-4 h-4" />
                    Editar
                </Link>
            </div>

            {/* Tabs */}
            <div className="border-b border-gray-200">
                <nav className="-mb-px flex gap-1">
                    {tabs.map(tab => (
                        <button
                            key={tab.key}
                            onClick={() => setActiveTab(tab.key)}
                            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                                activeTab === tab.key
                                    ? 'border-indigo-600 text-indigo-600'
                                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                            }`}
                        >
                            {tab.icon}
                            {tab.label}
                            {tab.count != null && (
                                <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                                    activeTab === tab.key ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'
                                }`}>
                                    {tab.count}
                                </span>
                            )}
                        </button>
                    ))}
                </nav>
            </div>

            {/* Tab content */}
            {activeTab === 'info' && (
                <div className="card space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div>
                            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Estado</p>
                            <div className={`inline-flex items-center gap-1.5 text-sm font-medium px-2.5 py-1 rounded-full ${
                                camp.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                            }`}>
                                {camp.is_active
                                    ? <><CheckCircle className="w-3.5 h-3.5" /> Activo</>
                                    : <><XCircle className="w-3.5 h-3.5" /> Inactivo</>}
                            </div>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Inscripciones</p>
                            <p className="text-sm text-gray-700">
                                <span className="text-lg font-bold text-gray-900">{campEnrollments.length}</span>
                                {camp.capacity ? ` / ${camp.capacity}` : ''} niños
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Fecha inicio</p>
                            <p className="text-sm text-gray-700">{fmt(camp.start_date)}</p>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Fecha fin</p>
                            <p className="text-sm text-gray-700">{fmt(camp.end_date)}</p>
                        </div>
                        {(camp.age_min != null || camp.age_max != null) && (
                            <div>
                                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Rango de edad</p>
                                <p className="text-sm text-gray-700">{camp.age_min ?? '?'} – {camp.age_max ?? '?'} años</p>
                            </div>
                        )}
                        {camp.description && (
                            <div className="sm:col-span-2">
                                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Descripción</p>
                                <p className="text-sm text-gray-700">{camp.description}</p>
                            </div>
                        )}
                    </div>
                    <div className="grid grid-cols-4 gap-4 pt-4 border-t border-gray-100">
                        <div className="text-center">
                            <p className="text-2xl font-bold text-indigo-600">{campGroups.length}</p>
                            <p className="text-xs text-gray-500 mt-0.5">Grupos</p>
                        </div>
                        <div className="text-center">
                            <p className="text-2xl font-bold text-indigo-600">{campWeeks.length}</p>
                            <p className="text-xs text-gray-500 mt-0.5">Semanas</p>
                        </div>
                        <div className="text-center">
                            <p className="text-2xl font-bold text-indigo-600">{campEnrollments.length}</p>
                            <p className="text-xs text-gray-500 mt-0.5">Niños inscritos</p>
                        </div>
                        <div className="text-center">
                            <p className="text-2xl font-bold text-indigo-600">{totalStaffCount}</p>
                            <p className="text-xs text-gray-500 mt-0.5">Personal</p>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'groups' && (
                <div className="card">
                    <GroupEditor campId={id} />
                </div>
            )}

            {activeTab === 'weeks' && (
                <div className="card">
                    <WeekEditor campId={id} />
                </div>
            )}

            {activeTab === 'staff' && (
                <StaffPlanner campId={id} />
            )}
        </div>
    );
}
