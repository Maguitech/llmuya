import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDataStore } from '../../stores/dataStore';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import {
    Plus,

    AlertTriangle,
    Clock,
    CheckCircle,
    ChevronRight,
    Search,
    Camera
} from 'lucide-react';
import type { IncidentSeverity, IncidentStatus, IncidentType } from '../../types';

export function IncidentsListPage() {
    const { incidents, children, enrollments } = useDataStore();
    const scope = useAttendanceScope();
    const [searchTerm, setSearchTerm] = useState('');
    const [filterSeverity, setFilterSeverity] = useState<string>('');
    const [filterStatus, setFilterStatus] = useState<string>('');

    // Non-admins (coordinators, monitors) only see incidents of children in their scoped camps
    const scopedIncidents = scope.mode === 'admin' ? incidents : incidents.filter(i => {
        if (!i.child_id) return false;
        return enrollments.some(e =>
            e.child_id === i.child_id &&
            e.status !== 'cancelled' &&
            scope.campIds.includes(e.camp_id)
        );
    });

    const filteredIncidents = scopedIncidents.filter(incident => {
        const child = children.find(c => c.id === incident.child_id);
        const childName = child ? `${child.first_name} ${child.last_name}`.toLowerCase() : '';

        const matchesSearch = incident.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            childName.includes(searchTerm.toLowerCase());
        const matchesSeverity = !filterSeverity || incident.severity === filterSeverity;
        const matchesStatus = !filterStatus || incident.status === filterStatus;

        return matchesSearch && matchesSeverity && matchesStatus;
    }).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const getSeverityBadge = (severity: IncidentSeverity) => {
        const styles: Record<IncidentSeverity, string> = {
            low: 'bg-green-100 text-green-700',
            medium: 'bg-amber-100 text-amber-700',
            high: 'bg-orange-100 text-orange-700',
            critical: 'bg-red-100 text-red-700',
        };
        const labels: Record<IncidentSeverity, string> = {
            low: 'Baja',
            medium: 'Media',
            high: 'Alta',
            critical: 'Crítica',
        };
        return (
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[severity]}`}>
                {labels[severity]}
            </span>
        );
    };

    const getStatusIcon = (status: IncidentStatus) => {
        switch (status) {
            case 'resolved':
                return <CheckCircle className="w-5 h-5 text-green-600" />;
            case 'under_review':
            case 'parent_notified':
                return <Clock className="w-5 h-5 text-amber-600" />;
            case 'escalated':
                return <AlertTriangle className="w-5 h-5 text-red-600" />;
            default:
                return <Clock className="w-5 h-5 text-gray-400" />;
        }
    };

    const getTypeLabel = (type: IncidentType) => {
        const labels: Record<IncidentType, string> = {
            absence: 'Ausencia',
            illness: 'Enfermedad',
            injury: 'Lesión',
            behavior: 'Conducta',
            allergy_reaction: 'Reacción alérgica',
            medication: 'Medicación',
            pickup: 'Recogida',
            conflict: 'Conflicto',
            equipment: 'Material',
            other: 'Otro',
        };
        return labels[type];
    };

    const unresolvedCount = scopedIncidents.filter(i => i.status !== 'resolved').length;
    const criticalCount = scopedIncidents.filter(i =>
        (i.severity === 'critical' || i.severity === 'high') && i.status !== 'resolved'
    ).length;

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Incidencias</h1>
                    <p className="text-gray-500">
                        {unresolvedCount} pendientes
                        {criticalCount > 0 && (
                            <span className="text-red-600 font-medium"> • {criticalCount} críticas</span>
                        )}
                    </p>
                </div>
                <Link to="/incidents/new" className="btn-primary inline-flex items-center gap-2">
                    <Plus className="w-5 h-5" />
                    Nueva Incidencia
                </Link>
            </div>

            {/* Filters */}
            <div className="card">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3">
                    <div className="relative sm:col-span-2 lg:col-span-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Buscar incidencias..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="input pl-10"
                        />
                    </div>
                    <select
                        value={filterSeverity}
                        onChange={(e) => setFilterSeverity(e.target.value)}
                        className="input w-full min-w-0"
                    >
                        <option value="">Todas las severidades</option>
                        <option value="low">Baja</option>
                        <option value="medium">Media</option>
                        <option value="high">Alta</option>
                        <option value="critical">Crítica</option>
                    </select>
                    <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="input w-full min-w-0"
                    >
                        <option value="">Todos los estados</option>
                        <option value="reported">Reportada</option>
                        <option value="under_review">En revisión</option>
                        <option value="parent_notified">Padre notificado</option>
                        <option value="resolved">Resuelta</option>
                        <option value="escalated">Escalada</option>
                    </select>
                </div>
            </div>

            {/* Incidents List */}
            {filteredIncidents.length === 0 ? (
                <div className="card text-center py-12">
                    <AlertTriangle className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                        {searchTerm || filterSeverity || filterStatus
                            ? 'No se encontraron incidencias'
                            : 'No hay incidencias registradas'}
                    </h3>
                    <p className="text-gray-500">
                        {searchTerm || filterSeverity || filterStatus
                            ? 'Prueba con otros filtros'
                            : '¡Excelente! Todo está en orden'}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {filteredIncidents.map((incident) => {
                        const child = children.find(c => c.id === incident.child_id);

                        return (
                            <Link
                                key={incident.id}
                                to={`/incidents/${incident.id}`}
                                className="card-hover block"
                            >
                                <div className="flex items-start gap-4">
                                    <div className={`p-2 rounded-lg ${incident.severity === 'critical' || incident.severity === 'high'
                                        ? 'bg-red-100'
                                        : incident.severity === 'medium'
                                            ? 'bg-amber-100'
                                            : 'bg-gray-100'
                                        }`}>
                                        {getStatusIcon(incident.status)}
                                    </div>

                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-start justify-between gap-4">
                                            <div>
                                                <h3 className="font-semibold text-gray-900">{incident.title}</h3>
                                                <p className="text-sm text-gray-500 mt-1 line-clamp-2">
                                                    {incident.description}
                                                </p>
                                            </div>
                                            <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-3 mt-3">
                                            {getSeverityBadge(incident.severity)}
                                            <span className="text-xs text-gray-500">
                                                {getTypeLabel(incident.type)}
                                            </span>
                                            {child && (
                                                <span className="text-xs text-gray-500">
                                                    • {child.first_name} {child.last_name}
                                                </span>
                                            )}
                                            <span className="text-xs text-gray-400">
                                                • {new Date(incident.date).toLocaleDateString('es-ES')}
                                            </span>
                                            {incident.parent_notified && (
                                                <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs">
                                                    Padre notificado
                                                </span>
                                            )}
                                            {incident.attachments && incident.attachments.length > 0 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">
                                                    <Camera className="w-3 h-3" />
                                                    {incident.attachments.length}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
