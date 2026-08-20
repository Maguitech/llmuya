import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import { supabase } from '../../lib/supabase';
import { confirmDialog } from '../../components/ui/feedback';
import {
    AlertTriangle,
    CheckCircle,
    X,
    User,
    Trash2,
    UserX,
    Building2,
    Loader2,
    Calendar,
} from 'lucide-react';
import type { Alert, AlertPriority, AlertStatus } from '../../types';

// ISO day 1=Mon ... 7=Sun from YYYY-MM-DD
function getISODayOfWeek(dateStr: string): number {
    const d = new Date(dateStr + 'T12:00:00');
    const day = d.getDay();
    return day === 0 ? 7 : day;
}

export function AlertsPage() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const {
        alerts, acknowledgeAlert, resolveAlert, updateAlert, removeAlert, clearAlerts, addAlert,
        children, camps, groups, services, weeks, enrollments,
    } = useDataStore();

    const today = new Date().toISOString().split('T')[0];
    const [detectDate, setDetectDate] = useState(today);
    const [detecting, setDetecting] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [filterCampId, setFilterCampId] = useState('');
    const [filterGroupId, setFilterGroupId] = useState('');
    const [filterServiceId, setFilterServiceId] = useState('');

    // Non-admins (coordinators) only see alerts of their assigned camps
    const scope = useAttendanceScope();
    const isInScope = (a: Alert): boolean => {
        if (scope.mode === 'admin') return true;
        if (a.camp_id) return scope.campIds.includes(a.camp_id);
        if (a.child_id) {
            return enrollments.some(e =>
                e.child_id === a.child_id && e.status !== 'cancelled' && scope.campIds.includes(e.camp_id)
            );
        }
        return false;
    };
    const scopedAlerts = alerts.filter(isInScope);

    // Missing-attendance alerts live in their own grouped section, not mixed with the rest
    const missingAlerts = scopedAlerts.filter(a =>
        a.type === 'missing_attendance' && a.status !== 'resolved' && a.status !== 'dismissed'
    );
    const activeAlerts = scopedAlerts.filter(a =>
        a.status !== 'resolved' && a.status !== 'dismissed' && a.type !== 'missing_attendance'
    );
    const resolvedAlerts = scopedAlerts.filter(a => a.status === 'resolved');

    const getPriorityStyles = (priority: AlertPriority) => {
        const styles: Record<AlertPriority, { bg: string; border: string; icon: string }> = {
            critical: { bg: 'bg-red-50', border: 'border-red-500', icon: 'text-red-600' },
            urgent: { bg: 'bg-orange-50', border: 'border-orange-500', icon: 'text-orange-600' },
            high: { bg: 'bg-amber-50', border: 'border-amber-500', icon: 'text-amber-600' },
            medium: { bg: 'bg-yellow-50', border: 'border-yellow-500', icon: 'text-yellow-600' },
            low: { bg: 'bg-blue-50', border: 'border-blue-400', icon: 'text-blue-600' },
        };
        return styles[priority];
    };

    const getPriorityLabel = (priority: AlertPriority) => {
        const labels: Record<AlertPriority, string> = {
            critical: 'Crítica',
            urgent: 'Urgente',
            high: 'Alta',
            medium: 'Media',
            low: 'Baja',
        };
        return labels[priority];
    };

    const getStatusBadge = (status: AlertStatus) => {
        const styles: Record<AlertStatus, string> = {
            active: 'bg-red-100 text-red-700',
            acknowledged: 'bg-amber-100 text-amber-700',
            in_progress: 'bg-blue-100 text-blue-700',
            resolved: 'bg-green-100 text-green-700',
            dismissed: 'bg-gray-100 text-gray-700',
        };
        const labels: Record<AlertStatus, string> = {
            active: 'Activa',
            acknowledged: 'Vista',
            in_progress: 'En progreso',
            resolved: 'Resuelta',
            dismissed: 'Descartada',
        };
        return (
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
                {labels[status]}
            </span>
        );
    };

    const handleAcknowledge = async (alertId: string) => {
        if (!user) return;
        const patch = {
            status: 'acknowledged' as const,
            acknowledged_by: user.id,
            acknowledged_at: new Date().toISOString(),
        };
        const { error } = await supabase.from('alerts').update(patch).eq('id', alertId);
        if (!error) acknowledgeAlert(alertId, user.id);
    };

    const handleResolve = async (alertId: string) => {
        if (!user) return;
        const patch = {
            status: 'resolved' as const,
            resolved_by: user.id,
            resolved_at: new Date().toISOString(),
        };
        const { error } = await supabase.from('alerts').update(patch).eq('id', alertId);
        if (!error) resolveAlert(alertId, user.id);
    };

    const handleDismiss = async (alertId: string) => {
        const patch = {
            status: 'dismissed' as const,
            dismissed_by: user?.id ?? undefined,
            dismissed_at: new Date().toISOString(),
        };
        const { error } = await supabase.from('alerts').update(patch).eq('id', alertId);
        if (!error) updateAlert(alertId, patch);
    };

    const handleDelete = async (alertId: string) => {
        const { error } = await supabase.from('alerts').delete().eq('id', alertId);
        if (!error) removeAlert(alertId);
    };

    const handleDeleteAll = async () => {
        if (!user?.organization_id) return;
        const ok = await confirmDialog({
            title: `¿Borrar todas las alertas (${scopedAlerts.length})?`,
            message: 'Esta acción no se puede deshacer.',
            confirmLabel: 'Borrar todas',
            tone: 'danger',
        });
        if (!ok) return;
        if (scope.mode === 'admin') {
            const { error } = await supabase.from('alerts').delete().eq('organization_id', user.organization_id);
            if (!error) clearAlerts();
        } else {
            // Coordinators only delete the alerts of their scope
            const ids = scopedAlerts.map(a => a.id);
            const { error } = await supabase.from('alerts').delete().in('id', ids);
            if (!error) ids.forEach(id => removeAlert(id));
        }
    };

    // ── Detección global de faltas: todos los centros, grupos y servicios ────
    const handleDetectMissing = async () => {
        if (!user?.organization_id) return;
        setDetecting(true);
        setFeedback(null);
        try {
            const dow = getISODayOfWeek(detectDate);
            const activeWeeks = weeks.filter(w =>
                w.start_date <= detectDate && w.end_date >= detectDate &&
                (scope.mode === 'admin' || scope.campIds.includes(w.camp_id))
            );
            if (activeWeeks.length === 0) {
                setFeedback('No hay ninguna semana activa para esa fecha.');
                return;
            }
            const weekCampMap = new Map(activeWeeks.map(w => [w.id, w.camp_id]));

            // Contratados ese día (todos los servicios, todas las semanas activas)
            const { data: esData } = await supabase
                .from('enrollment_services')
                .select('enrollment_id, service_id, week_id')
                .in('week_id', activeWeeks.map(w => w.id))
                .contains('days', [dow]);

            // Asistencias ya registradas ese día (cualquier estado ≠ pendiente cuenta como gestionado)
            const { data: attData } = await supabase
                .from('daily_attendance')
                .select('enrollment_id, service_id, status')
                .eq('date', detectDate);
            const attended = new Set(
                (attData ?? [])
                    .filter(a => a.status && a.status !== 'pending')
                    .map(a => `${a.enrollment_id}|${a.service_id}`)
            );

            // Alertas de falta ya existentes para esa fecha (no duplicar)
            const existing = new Set(
                alerts
                    .filter(a => a.type === 'missing_attendance' && a.date === detectDate && a.status !== 'resolved' && a.status !== 'dismissed')
                    .map(a => `${a.enrollment_id ?? ''}|${a.service_id ?? ''}`)
            );

            const payload = [];
            for (const es of esData ?? []) {
                const key = `${es.enrollment_id}|${es.service_id}`;
                if (attended.has(key) || existing.has(key)) continue;
                const enr = enrollments.find(e => e.id === es.enrollment_id && e.status !== 'cancelled');
                if (!enr) continue;
                if (weekCampMap.get(es.week_id) !== enr.camp_id) continue;
                const child = children.find(c => c.id === enr.child_id);
                if (!child) continue;
                const service = services.find(s => s.id === es.service_id);
                payload.push({
                    organization_id: user.organization_id,
                    type: 'missing_attendance' as const,
                    priority: 'medium' as const,
                    status: 'active' as const,
                    child_id: child.id,
                    enrollment_id: enr.id,
                    service_id: es.service_id,
                    camp_id: enr.camp_id,
                    group_id: enr.group_id ?? null,
                    date: detectDate,
                    title: `Asistencia pendiente: ${child.first_name} ${child.last_name}`,
                    message: `Sin registrar en ${service?.name ?? 'el servicio'}.`,
                    recommended_action: 'Verificar llegada o contactar a la familia.',
                });
            }

            if (payload.length === 0) {
                setFeedback('No hay faltas pendientes: todos los contratados de ese día están registrados.');
                return;
            }

            // Insertar por lotes de 100
            let created = 0;
            for (let i = 0; i < payload.length; i += 100) {
                const { data, error } = await supabase.from('alerts').insert(payload.slice(i, i + 100)).select();
                if (!error && data) {
                    data.forEach(a => addAlert(a as Alert));
                    created += data.length;
                }
            }
            setFeedback(`${created} falta${created !== 1 ? 's' : ''} detectada${created !== 1 ? 's' : ''} en todos los centros.`);
        } finally {
            setDetecting(false);
        }
    };

    // ── Agrupación y filtros de faltas ────────────────────────────────────────
    // Las alertas creadas por el trigger pueden venir sin camp_id/group_id;
    // los deducimos de la inscripción para poder agrupar correctamente.
    const enrOf = (a: Alert) => a.enrollment_id
        ? enrollments.find(e => e.id === a.enrollment_id)
        : enrollments.find(e => e.child_id === a.child_id && e.status !== 'cancelled');
    const effCamp = (a: Alert): string | null => a.camp_id ?? enrOf(a)?.camp_id ?? null;
    const effGroup = (a: Alert): string | null => a.group_id ?? enrOf(a)?.group_id ?? null;

    const filteredMissing = missingAlerts.filter(a =>
        (!filterCampId || effCamp(a) === filterCampId) &&
        (!filterGroupId || effGroup(a) === filterGroupId) &&
        (!filterServiceId || a.service_id === filterServiceId)
    );

    // camp_id -> group_id -> alerts
    const missingByCamp = new Map<string, Map<string, typeof missingAlerts>>();
    for (const a of filteredMissing) {
        const campKey = effCamp(a) ?? 'sin-centro';
        const groupKey = effGroup(a) ?? 'sin-grupo';
        if (!missingByCamp.has(campKey)) missingByCamp.set(campKey, new Map());
        const byGroup = missingByCamp.get(campKey)!;
        if (!byGroup.has(groupKey)) byGroup.set(groupKey, []);
        byGroup.get(groupKey)!.push(a);
    }
    const campName = (id: string) => camps.find(c => c.id === id)?.name ?? 'Sin centro';
    const groupName = (id: string) => groups.find(g => g.id === id)?.name ?? 'Sin grupo';
    const serviceName = (id?: string) => services.find(s => s.id === id)?.name ?? '';
    const missingCampIds = [...new Set(missingAlerts.map(a => effCamp(a) ?? ''))].filter(Boolean);
    const missingGroupOptions = groups.filter(g =>
        (!filterCampId || g.camp_id === filterCampId) &&
        missingAlerts.some(a => effGroup(a) === g.id)
    );

    const criticalCount = activeAlerts.filter(a => a.priority === 'critical' || a.priority === 'urgent').length;

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{t('alerts.title')}</h1>
                    <p className="text-gray-500">
                        {activeAlerts.length} activas
                        {criticalCount > 0 && (
                            <span className="text-red-600 font-medium"> • {criticalCount} críticas</span>
                        )}
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-gray-400" />
                        <input
                            type="date"
                            value={detectDate}
                            onChange={e => setDetectDate(e.target.value)}
                            className="input !py-2 w-auto"
                        />
                    </div>
                    <button
                        onClick={handleDetectMissing}
                        disabled={detecting}
                        className="btn-secondary inline-flex items-center gap-2 text-sm py-2 disabled:opacity-50"
                    >
                        {detecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
                        Detectar faltas
                    </button>
                    {scopedAlerts.length > 0 && (
                        <button
                            onClick={handleDeleteAll}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-sm font-medium transition-colors"
                        >
                            <Trash2 className="w-4 h-4" />
                            Borrar todas
                        </button>
                    )}
                </div>
            </div>

            {feedback && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-800 flex items-center justify-between gap-3">
                    <span>{feedback}</span>
                    <button onClick={() => setFeedback(null)} className="text-blue-400 hover:text-blue-600 flex-shrink-0">
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* ── Faltas de asistencia (agrupadas por centro y grupo) ────── */}
            {missingAlerts.length > 0 && (
                <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                            <UserX className="w-5 h-5 text-amber-500" />
                            Faltas de asistencia
                            <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-bold">{filteredMissing.length}</span>
                        </h2>
                        {/* Filtros */}
                        <div className="flex gap-2 flex-wrap">
                            <select
                                value={filterCampId}
                                onChange={e => { setFilterCampId(e.target.value); setFilterGroupId(''); }}
                                className="input !py-1.5 text-sm w-auto"
                            >
                                <option value="">Todos los centros</option>
                                {missingCampIds.map(id => <option key={id} value={id}>{campName(id)}</option>)}
                            </select>
                            <select
                                value={filterGroupId}
                                onChange={e => setFilterGroupId(e.target.value)}
                                className="input !py-1.5 text-sm w-auto"
                            >
                                <option value="">Todos los grupos</option>
                                {missingGroupOptions.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                            </select>
                            <select
                                value={filterServiceId}
                                onChange={e => setFilterServiceId(e.target.value)}
                                className="input !py-1.5 text-sm w-auto"
                            >
                                <option value="">Todos los servicios</option>
                                {services.filter(s => missingAlerts.some(a => a.service_id === s.id)).map(s => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {[...missingByCamp.entries()].map(([campId, byGroup]) => {
                        const campTotal = [...byGroup.values()].reduce((n, arr) => n + arr.length, 0);
                        return (
                            <div key={campId} className="card p-0 overflow-hidden">
                                {/* Cabecera del centro */}
                                <div className="px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center gap-2">
                                    <Building2 className="w-4 h-4 text-gray-400" />
                                    <span className="font-semibold text-gray-900">{campId === 'sin-centro' ? 'Sin centro' : campName(campId)}</span>
                                    <span className="text-xs text-gray-500">· {campTotal} falta{campTotal !== 1 ? 's' : ''}</span>
                                </div>
                                {[...byGroup.entries()].map(([groupId, groupAlerts]) => (
                                    <div key={groupId}>
                                        {/* Subcabecera del grupo */}
                                        <div className="px-4 py-1.5 bg-gray-50/60 border-b border-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                                            {groupId === 'sin-grupo' ? 'Sin grupo' : groupName(groupId)} · {groupAlerts.length}
                                        </div>
                                        <div className="divide-y divide-gray-50">
                                            {groupAlerts.map(alert => {
                                                const child = alert.child_id ? children.find(c => c.id === alert.child_id) : null;
                                                return (
                                                    <div key={alert.id} className="px-4 py-2.5 flex items-center gap-3">
                                                        <div className="w-8 h-8 bg-amber-100 rounded-full flex items-center justify-center text-xs font-bold text-amber-700 flex-shrink-0">
                                                            {child ? `${child.first_name?.charAt(0)}${child.last_name?.charAt(0)}` : '?'}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-sm font-medium text-gray-900 truncate">
                                                                {child ? `${child.first_name} ${child.last_name}` : alert.title}
                                                            </p>
                                                            <p className="text-xs text-gray-400">
                                                                {serviceName(alert.service_id)}{alert.date ? ` · ${new Date(alert.date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : ''}
                                                            </p>
                                                        </div>
                                                        <button
                                                            onClick={() => handleResolve(alert.id)}
                                                            className="btn-success text-xs py-1 px-2.5 flex-shrink-0"
                                                        >
                                                            Resolver
                                                        </button>
                                                        <button
                                                            onClick={() => handleDelete(alert.id)}
                                                            className="p-1.5 text-gray-400 hover:text-red-600 flex-shrink-0"
                                                            title="Borrar"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Critical Alerts Banner */}
            {criticalCount > 0 && (
                <div className="p-4 bg-red-600 text-white rounded-xl flex items-center gap-4">
                    <div className="p-2 bg-white/20 rounded-lg">
                        <AlertTriangle className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                        <p className="font-semibold">¡Atención! Hay {criticalCount} alertas críticas</p>
                        <p className="text-red-100 text-sm">Requieren atención inmediata</p>
                    </div>
                </div>
            )}

            {/* Active Alerts */}
            <div className="space-y-4">
                <h2 className="text-lg font-semibold text-gray-900">Alertas Activas</h2>

                {activeAlerts.length === 0 ? (
                    <div className="card text-center py-12">
                        <CheckCircle className="w-16 h-16 mx-auto text-green-300 mb-4" />
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">¡Todo en orden!</h3>
                        <p className="text-gray-500">No hay alertas activas en este momento</p>
                    </div>
                ) : (
                    activeAlerts
                        .sort((a, b) => {
                            const priorityOrder = { critical: 0, urgent: 1, high: 2, medium: 3, low: 4 };
                            return priorityOrder[a.priority] - priorityOrder[b.priority];
                        })
                        .map((alert) => {
                            const styles = getPriorityStyles(alert.priority);
                            const child = alert.child_id ? children.find(c => c.id === alert.child_id) : null;

                            return (
                                <div
                                    key={alert.id}
                                    className={`card border-l-4 ${styles.bg} ${styles.border}`}
                                >
                                    <div className="flex items-start gap-4">
                                        <div className={`p-2 rounded-lg bg-white ${styles.icon}`}>
                                            <AlertTriangle className="w-5 h-5" />
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-4">
                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <h3 className="font-semibold text-gray-900">{alert.title}</h3>
                                                        {getStatusBadge(alert.status)}
                                                    </div>
                                                    {child && (
                                                        <div className="flex items-center gap-1.5 mt-1">
                                                            <User className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                                                            <span className="text-sm font-medium text-gray-700">
                                                                {child.first_name} {child.last_name}
                                                            </span>
                                                        </div>
                                                    )}
                                                    <p className="text-sm text-gray-600 mt-1">{alert.message}</p>
                                                    {alert.recommended_action && (
                                                        <p className="text-sm text-blue-600 mt-2">
                                                            <strong>Acción recomendada:</strong> {alert.recommended_action}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-2">
                                                    <span className={`px-2 py-1 rounded text-xs font-medium ${alert.priority === 'critical' ? 'bg-red-600 text-white' :
                                                        alert.priority === 'urgent' ? 'bg-orange-600 text-white' :
                                                            'bg-gray-200 text-gray-700'
                                                        }`}>
                                                        {getPriorityLabel(alert.priority)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-200">
                                                <span className="text-xs text-gray-500">
                                                    {new Date(alert.created_at).toLocaleString('es-ES')}
                                                </span>

                                                <div className="flex gap-2">
                                                    {alert.status === 'active' && (
                                                        <button
                                                            onClick={() => handleAcknowledge(alert.id)}
                                                            className="btn-secondary text-xs py-1 px-3"
                                                        >
                                                            Marcar como vista
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => handleResolve(alert.id)}
                                                        className="btn-success text-xs py-1 px-3"
                                                    >
                                                        Resolver
                                                    </button>
                                                    <button
                                                        onClick={() => handleDismiss(alert.id)}
                                                        className="p-1.5 text-gray-400 hover:text-gray-600"
                                                        title="Descartar"
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(alert.id)}
                                                        className="p-1.5 text-gray-400 hover:text-red-600"
                                                        title="Borrar"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                )}
            </div>

            {/* Resolved Alerts */}
            {resolvedAlerts.length > 0 && (
                <div className="space-y-4">
                    <h2 className="text-lg font-semibold text-gray-900">Resueltas Recientemente</h2>
                    <div className="card divide-y divide-gray-100">
                        {resolvedAlerts.slice(0, 5).map((alert) => (
                            <div key={alert.id} className="py-3 flex items-center gap-4 first:pt-0 last:pb-0">
                                <CheckCircle className="w-5 h-5 text-green-600" />
                                <div className="flex-1 min-w-0">
                                    <p className="font-medium text-gray-700">{alert.title}</p>
                                    <p className="text-sm text-gray-500">
                                        Resuelta el {alert.resolved_at && new Date(alert.resolved_at).toLocaleDateString('es-ES')}
                                    </p>
                                </div>
                                <button
                                    onClick={() => handleDelete(alert.id)}
                                    className="p-1.5 text-gray-400 hover:text-red-600 flex-shrink-0"
                                    title="Borrar"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
