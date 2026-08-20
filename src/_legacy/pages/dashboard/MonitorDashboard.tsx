import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import {
    Users,
    UserCheck,
    ClipboardList,
    Calendar,
    ArrowRight,
    Clock,
    MapPin,
    CalendarDays,
} from 'lucide-react';

const INCIDENT_STATUS_LABELS: Record<string, string> = {
    open: 'Abierta',
    in_progress: 'En curso',
    resolved: 'Resuelta',
    closed: 'Cerrada',
};

function getGreeting() {
    const h = new Date().getHours();
    if (h < 13) return 'Buenos días';
    if (h < 21) return 'Buenas tardes';
    return 'Buenas noches';
}

export function MonitorDashboard() {
    const { user } = useAuth();
    const { children, incidents, attendance, absenceNotifications, enrollments } = useDataStore();
    const scope = useAttendanceScope();

    const today = new Date().toISOString().split('T')[0];

    // Enrollments visible to this monitor (same logic as AttendancePage)
    const scopedEnrollmentIds = useMemo(() => {
        if (scope.mode === 'none') return new Set<string>();
        return new Set(
            enrollments
                .filter(e =>
                    e.status !== 'cancelled' &&
                    scope.campIds.includes(e.camp_id) &&
                    (scope.visibleGroupIds === null ||
                        (e.group_id != null && scope.visibleGroupIds.includes(e.group_id)))
                )
                .map(e => e.id)
        );
    }, [enrollments, scope]);

    // Child IDs visible to this monitor
    const scopedChildIds = useMemo(() => {
        if (scope.mode === 'none') return new Set<string>();
        return new Set(
            enrollments
                .filter(e => scopedEnrollmentIds.has(e.id))
                .map(e => e.child_id)
        );
    }, [enrollments, scopedEnrollmentIds]);

    const scopedChildCount = scopedChildIds.size;

    // Today's attendance — only for scoped enrollments
    const todayAttendance = useMemo(() =>
        attendance.filter(a => a.date === today && scopedEnrollmentIds.has(a.enrollment_id)),
        [attendance, today, scopedEnrollmentIds]
    );

    const presentToday = todayAttendance.filter(a => a.status === 'present' || a.status === 'late').length;

    // Pending = enrolled children with no attendance record yet today
    const pendingToday = scopedEnrollmentIds.size - todayAttendance.length;

    // Today's absences — only for scoped children
    const todayAbsences = useMemo(() =>
        absenceNotifications.filter(n =>
            n.is_active &&
            n.start_date <= today &&
            n.end_date >= today &&
            scopedChildIds.has(n.child_id)
        ),
        [absenceNotifications, today, scopedChildIds]
    );

    // My open incidents (reported by me)
    const myIncidents = useMemo(
        () => incidents.filter(i => i.reported_by === user?.id && i.status !== 'resolved'),
        [incidents, user?.id]
    );

    const getChildName = (childId: string) => {
        const child = children.find(c => c.id === childId);
        return child ? `${child.first_name} ${child.last_name}` : '—';
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Welcome header */}
            <div>
                <h1 className="text-2xl font-bold text-gray-900">
                    ¡{getGreeting()}, {user?.first_name || user?.full_name}!
                </h1>
                <p className="text-gray-500 mt-1">
                    {new Date().toLocaleDateString('es-ES', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                    })}
                </p>
                {scope.contextLabel && (
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-indigo-600 font-medium flex-wrap">
                        <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                        {scope.contextLabel}
                    </p>
                )}
            </div>

            {/* No active week */}
            {scope.mode === 'none' && (
                <div className="card text-center py-10 text-gray-500">
                    <Calendar className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="font-medium text-gray-700">Sin asignación activa esta semana</p>
                    <p className="text-sm mt-1">Contacta con tu coordinador si crees que es un error.</p>
                </div>
            )}

            {scope.mode !== 'none' && (
                <>
                    {/* Stats */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="card bg-gradient-to-br from-blue-500 to-blue-600 text-white">
                            <Users className="w-8 h-8 mb-2 opacity-80" />
                            <p className="text-3xl font-bold">{scopedChildCount}</p>
                            <p className="text-blue-100 text-sm">
                                {scope.mode === 'lead' ? 'Niños del centro' : 'Niños de mi grupo'}
                            </p>
                        </div>
                        <div className="card bg-gradient-to-br from-green-500 to-green-600 text-white">
                            <UserCheck className="w-8 h-8 mb-2 opacity-80" />
                            <p className="text-3xl font-bold">{presentToday}</p>
                            <p className="text-green-100 text-sm">Presentes hoy</p>
                        </div>
                        <div className="card bg-gradient-to-br from-amber-500 to-amber-600 text-white">
                            <Clock className="w-8 h-8 mb-2 opacity-80" />
                            <p className="text-3xl font-bold">{Math.max(0, pendingToday)}</p>
                            <p className="text-amber-100 text-sm">Pendientes</p>
                        </div>
                        <div className="card bg-gradient-to-br from-purple-500 to-purple-600 text-white">
                            <Calendar className="w-8 h-8 mb-2 opacity-80" />
                            <p className="text-3xl font-bold">{todayAbsences.length}</p>
                            <p className="text-purple-100 text-sm">Ausencias hoy</p>
                        </div>
                    </div>

                    {/* Main actions */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <Link to="/attendance" className="card-hover group">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-blue-100 rounded-xl">
                                    <UserCheck className="w-6 h-6 text-blue-600" />
                                </div>
                                <ArrowRight className="w-5 h-5 text-gray-400 group-hover:text-blue-600 transition-colors" />
                            </div>
                            <h3 className="text-lg font-semibold text-gray-900">Control de Asistencia</h3>
                            <p className="text-gray-500 mt-1">Marca la asistencia del día</p>
                            {Math.max(0, pendingToday) > 0 && (
                                <span className="inline-block mt-3 px-3 py-1 bg-amber-100 text-amber-700 rounded-full text-sm font-medium">
                                    {Math.max(0, pendingToday)} por marcar
                                </span>
                            )}
                        </Link>

                        <Link to="/my-assignments" className="card-hover group">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-indigo-100 rounded-xl">
                                    <CalendarDays className="w-6 h-6 text-indigo-600" />
                                </div>
                                <ArrowRight className="w-5 h-5 text-gray-400 group-hover:text-indigo-600 transition-colors" />
                            </div>
                            <h3 className="text-lg font-semibold text-gray-900">Mis Asignaciones</h3>
                            <p className="text-gray-500 mt-1">Centros, grupos y semanas a tu cargo</p>
                        </Link>

                        <Link to="/incidents/new" className="card-hover group">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-purple-100 rounded-xl">
                                    <ClipboardList className="w-6 h-6 text-purple-600" />
                                </div>
                                <ArrowRight className="w-5 h-5 text-gray-400 group-hover:text-purple-600 transition-colors" />
                            </div>
                            <h3 className="text-lg font-semibold text-gray-900">Reportar Incidencia</h3>
                            <p className="text-gray-500 mt-1">Registra una nueva incidencia</p>
                        </Link>
                    </div>

                    {/* Absences today */}
                    <div className="card">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                                <Calendar className="w-5 h-5 text-purple-500" />
                                Ausencias de hoy
                            </h2>
                        </div>

                        {todayAbsences.length === 0 ? (
                            <p className="text-gray-500 text-center py-4">No hay ausencias notificadas para hoy</p>
                        ) : (
                            <div className="space-y-2">
                                {todayAbsences.map((absence) => (
                                    <div
                                        key={absence.id}
                                        className="p-3 bg-gray-50 rounded-lg flex items-center justify-between"
                                    >
                                        <div>
                                            <p className="font-medium text-gray-900 text-sm">
                                                {getChildName(absence.child_id)}
                                            </p>
                                            <p className="text-xs text-gray-500 mt-0.5">
                                                {absence.reason || 'Sin motivo especificado'}
                                            </p>
                                        </div>
                                        {absence.is_medical && (
                                            <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs font-medium">
                                                Médica
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* My open incidents */}
                    {myIncidents.length > 0 && (
                        <div className="card">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-lg font-semibold text-gray-900">Mis incidencias abiertas</h2>
                                <Link to="/incidents" className="text-blue-600 hover:text-blue-700 text-sm">
                                    Ver todas
                                </Link>
                            </div>
                            <div className="space-y-2">
                                {myIncidents.map((incident) => (
                                    <div
                                        key={incident.id}
                                        className="p-3 bg-gray-50 rounded-lg flex items-center justify-between"
                                    >
                                        <div className="flex items-center gap-3">
                                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
                                                incident.severity === 'high' || incident.severity === 'critical'
                                                    ? 'bg-red-500'
                                                    : incident.severity === 'medium'
                                                        ? 'bg-amber-500'
                                                        : 'bg-green-500'
                                            }`} />
                                            <span className="font-medium text-gray-900 text-sm">{incident.title}</span>
                                        </div>
                                        <span className="text-sm text-gray-500">{INCIDENT_STATUS_LABELS[incident.status] ?? incident.status}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
