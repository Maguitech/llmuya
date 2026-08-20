import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { useDashboardStats } from '../../hooks/useDashboardStats';
import type { CenterStat, ServiceStat } from '../../hooks/useDashboardStats';
import {
    Users, UserCheck, AlertTriangle, ClipboardList,
    Building2, Calendar, TrendingUp, Heart,
    Pill, UserX, ShieldOff, Loader2, ArrowRight,
    Users2, Zap, X, UserPlus,
} from 'lucide-react';

function formatDate(dateStr: string) {
    return new Date(dateStr + 'T12:00:00').toLocaleDateString('ca-ES', { day: 'numeric', month: 'short' });
}

function KpiCard({
    label, value, sub, icon, color, link, alert,
}: {
    label: string; value: number | string; sub?: string;
    icon: React.ReactNode; color: string; link?: string; alert?: boolean;
}) {
    const inner = (
        <div className={`card flex items-center gap-4 ${link ? 'hover:shadow-md transition-shadow cursor-pointer' : ''} ${alert ? 'border-red-300 bg-red-50' : ''}`}>
            <div className={`${color} p-3 rounded-xl text-white flex-shrink-0`}>
                {icon}
            </div>
            <div className="min-w-0">
                <p className={`text-2xl font-bold ${alert ? 'text-red-700' : 'text-gray-900'}`}>{value}</p>
                <p className="text-sm text-gray-500 truncate">{label}</p>
                {sub && <p className="text-xs text-gray-400">{sub}</p>}
            </div>
        </div>
    );
    return link ? <Link to={link}>{inner}</Link> : inner;
}

// ── Barra de progreso CSS pura ─────────────────────────────────────────────
function Bar({ value, max, color = 'bg-indigo-500' }: { value: number; max: number; color?: string }) {
    const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
    return (
        <div className="flex items-center gap-2">
            <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs text-gray-400 w-6 text-right">{pct}%</span>
        </div>
    );
}

// ── Colores por índice de centro ───────────────────────────────────────────
const CAMP_COLORS = [
    'bg-indigo-500', 'bg-emerald-500', 'bg-amber-500',
    'bg-rose-500', 'bg-sky-500', 'bg-purple-500',
];

export function AdminDashboard() {
    const { user } = useAuth();
    const s = useDashboardStats();
    const { children } = useDataStore();

    // Modal showing the children affected by a given insight
    const [insightModal, setInsightModal] = useState<{ title: string; childIds: string[] } | null>(null);

    const name = user?.first_name || user?.full_name || '';
    const today = new Date().toISOString().split('T')[0];
    const dayName = new Date(today + 'T12:00:00').toLocaleDateString('ca-ES', { weekday: 'long' });

    // Centros presentes en los datos de ocupación (orden estable)
    const campIds = [...new Set(s.weekOccupancy.map(w => w.camp_id))];

    if (s.loading) {
        return (
            <div className="flex items-center justify-center py-32">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* ── Header ─────────────────────────────────────────────────── */}
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">
                        Hola, {name}! 👋
                    </h1>
                    <p className="text-gray-500 capitalize">{dayName} · {formatDate(today)}</p>
                </div>
                {s.activeWeek ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700 font-medium">
                        <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                        Semana activa: {s.activeWeek.name} · {s.activeWeek.camp_name}
                    </div>
                ) : s.nextWeek ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700 font-medium">
                        <Calendar className="w-4 h-4" />
                        Próxima semana en {s.nextWeek.daysUntil}d · {formatDate(s.nextWeek.start_date)}
                    </div>
                ) : null}
            </div>

            {/* ── KPIs globales ───────────────────────────────────────────── */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <KpiCard label="Niños registrados" value={s.totalChildren}
                    icon={<Users className="w-5 h-5" />} color="bg-blue-500" link="/children" />
                <KpiCard label="Inscritos" value={s.enrolledChildren}
                    sub={s.totalChildren > 0 ? `${Math.round(s.enrolledChildren / s.totalChildren * 100)}% del total` : undefined}
                    icon={<UserCheck className="w-5 h-5" />} color="bg-indigo-500" link="/children" />
                <KpiCard label="Familias" value={s.totalFamilies}
                    icon={<Users2 className="w-5 h-5" />} color="bg-violet-500" link="/children" />
                <KpiCard label="Presentes hoy" value={s.presentToday}
                    icon={<UserCheck className="w-5 h-5" />} color="bg-green-500" link="/attendance" />
                <KpiCard label="Alertas activas" value={s.activeAlerts}
                    icon={<AlertTriangle className="w-5 h-5" />}
                    color={s.criticalAlerts > 0 ? 'bg-red-500' : 'bg-amber-500'}
                    link="/alerts" alert={s.criticalAlerts > 0} />
                <KpiCard label="Incidencias" value={s.pendingIncidents}
                    icon={<ClipboardList className="w-5 h-5" />} color="bg-purple-500" link="/incidents" />
            </div>

            {/* ── Fila 2: Por centro + Ocupación semanal ─────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Por centro */}
                <div className="card">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-gray-400" />
                            Por centro
                        </h2>
                        <Link to="/admin/camps" className="text-xs text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
                            Ver centros <ArrowRight className="w-3 h-3" />
                        </Link>
                    </div>
                    <div className="space-y-3">
                        {s.centerStats.length === 0 ? (
                            <p className="text-sm text-gray-400 text-center py-4">Sin centros activos</p>
                        ) : s.centerStats.map((c: CenterStat, i: number) => {
                            const barValue = c.peakWeekChildren > 0 ? c.peakWeekChildren : c.enrolled;
                            const barMax = c.capacity ?? Math.max(...s.centerStats.map(x => x.peakWeekChildren > 0 ? x.peakWeekChildren : x.enrolled), 1);
                            const overCapacity = c.capacity != null && barValue > c.capacity;
                            return (
                                <div key={c.id}>
                                    <div className="flex items-center justify-between mb-1">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${CAMP_COLORS[i % CAMP_COLORS.length]}`} />
                                            <span className="text-sm font-medium text-gray-800 truncate">{c.name}</span>
                                        </div>
                                        <div className="flex items-center gap-2 text-xs text-gray-500 flex-shrink-0">
                                            <span className={`font-semibold ${overCapacity ? 'text-red-600' : 'text-gray-800'}`}>
                                                {barValue}
                                                {c.capacity != null && <span className="font-normal text-gray-400">/{c.capacity}</span>}
                                            </span>
                                            {c.avgWeeklyOccupancy > 0 && c.peakWeekChildren !== c.avgWeeklyOccupancy && (
                                                <span className="text-gray-400">~{c.avgWeeklyOccupancy} med</span>
                                            )}
                                            {c.groups > 0 && <span>{c.groups}g</span>}
                                            {c.monitors > 0 ? (
                                                <span className={`px-1.5 py-0.5 rounded ${c.ratio && c.ratio > 10 ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                                                    1:{c.ratio}
                                                </span>
                                            ) : c.enrolled > 0 ? (
                                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-600">Sin monitor</span>
                                            ) : null}
                                        </div>
                                    </div>
                                    <Bar
                                        value={barValue}
                                        max={barMax}
                                        color={overCapacity ? 'bg-red-500' : CAMP_COLORS[i % CAMP_COLORS.length]}
                                    />
                                </div>
                            );
                        })}
                    </div>
                    <p className="text-xs text-gray-400 mt-3">Pico semanal / capacidad · ratio monitor:niños</p>
                </div>

                {/* Ocupación semanal */}
                <div className="card">
                    <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2 mb-4">
                        <TrendingUp className="w-4 h-4 text-gray-400" />
                        Ocupación por semana
                    </h2>
                    {s.weekOccupancy.length === 0 ? (
                        <p className="text-sm text-gray-400 text-center py-4">Sin datos de ocupación</p>
                    ) : (
                        <div className="space-y-5 max-h-[560px] overflow-y-auto pr-1">
                            {campIds.map((campId, campIdx) => {
                                const campWeeks = s.weekOccupancy.filter(w => w.camp_id === campId);
                                if (campWeeks.length === 0) return null;
                                const campCapacity = s.centerStats.find(c => c.id === campId)?.capacity ?? null;
                                const campPeak = Math.max(...campWeeks.map(w => w.contracted));
                                const color = CAMP_COLORS[campIdx % CAMP_COLORS.length];
                                return (
                                    <div key={campId}>
                                        {/* Cabecera del centro */}
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-1.5">
                                                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`} />
                                                <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                                                    {campWeeks[0].camp_name}
                                                </span>
                                            </div>
                                            {campCapacity && (
                                                <span className="text-xs text-gray-400">Cap. {campCapacity}</span>
                                            )}
                                        </div>
                                        {/* Filas de semana */}
                                        <div className="space-y-1.5">
                                            {campWeeks.map(w => {
                                                const pct = campCapacity
                                                    ? Math.round((w.contracted / campCapacity) * 100)
                                                    : Math.round((w.contracted / campPeak) * 100);
                                                const isPeak = s.peakWeek?.week_id === w.week_id;
                                                const isOver = campCapacity != null && w.contracted > campCapacity;
                                                return (
                                                    <div key={w.week_id} className="flex items-center justify-between">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className={`text-sm truncate ${isPeak ? 'font-semibold text-amber-700' : 'text-gray-700'}`}>
                                                                {w.week_name}
                                                            </span>
                                                            <span className="text-xs text-gray-400 flex-shrink-0">{formatDate(w.start_date)}</span>
                                                        </div>
                                                        <div className="flex items-center gap-2 flex-shrink-0">
                                                            <span className="text-xs text-gray-400">{w.contracted}</span>
                                                            <span className={`text-xs font-semibold px-1.5 py-0.5 rounded min-w-[38px] text-center ${
                                                                isOver        ? 'bg-red-100 text-red-700' :
                                                                pct >= 90     ? 'bg-amber-100 text-amber-700' :
                                                                pct >= 70     ? 'bg-blue-100 text-blue-700' :
                                                                                'bg-gray-100 text-gray-600'
                                                            }`}>
                                                                {pct}%
                                                            </span>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    <p className="text-xs text-gray-400 mt-3">
                        {s.centerStats.some(c => c.capacity)
                            ? 'Porcentaje sobre capacidad · niños por semana'
                            : 'Porcentaje relativo al pico del centro · niños por semana'}
                    </p>
                </div>
            </div>

            {/* ── Fila 3: Servicios + Insights ───────────────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Distribución de servicios */}
                <div className="card">
                    <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2 mb-4">
                        <Zap className="w-4 h-4 text-gray-400" />
                        Servicios contratados
                    </h2>
                    {s.serviceStats.length === 0 ? (
                        <p className="text-sm text-gray-400 text-center py-4">Sin datos de servicios</p>
                    ) : (
                        <div className="space-y-3">
                            {s.serviceStats.map((svc: ServiceStat, i: number) => (
                                <div key={svc.service_id}>
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-sm text-gray-700">{svc.service_name}</span>
                                        <span className="text-sm font-semibold text-gray-900">{svc.contracted.toLocaleString()}</span>
                                    </div>
                                    <Bar
                                        value={svc.contracted}
                                        max={s.serviceStats[0]?.contracted ?? 1}
                                        color={CAMP_COLORS[i % CAMP_COLORS.length]}
                                    />
                                </div>
                            ))}
                            <p className="text-xs text-gray-400 pt-1">
                                Niños únicos con cada servicio contratado · temporada completa
                            </p>
                        </div>
                    )}
                </div>

                {/* Insights */}
                <div className="card">
                    <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2 mb-4">
                        <Zap className="w-4 h-4 text-gray-400" />
                        Insights
                    </h2>
                    <div className="space-y-2">
                        <InsightRow
                            icon={<UserX className="w-4 h-4" />}
                            label="Niños sin grupo asignado"
                            value={s.childrenWithoutGroup}
                            type={s.childrenWithoutGroup > 0 ? 'warning' : 'success'}
                            onClick={s.childrenWithoutGroup > 0 ? () => setInsightModal({ title: 'Niños sin grupo asignado', childIds: s.childrenWithoutGroupIds }) : undefined}
                        />
                        <InsightRow
                            icon={<Heart className="w-4 h-4" />}
                            label="Niños con alergias declaradas"
                            value={s.childrenWithAllergies}
                            type={s.childrenWithAllergies > 0 ? 'warning' : 'success'}
                            onClick={s.childrenWithAllergies > 0 ? () => setInsightModal({ title: 'Niños con alergias declaradas', childIds: s.childrenWithAllergiesIds }) : undefined}
                        />
                        <InsightRow
                            icon={<Pill className="w-4 h-4" />}
                            label="Niños con medicación"
                            value={s.childrenWithMedication}
                            type={s.childrenWithMedication > 0 ? 'info' : 'success'}
                            onClick={s.childrenWithMedication > 0 ? () => setInsightModal({ title: 'Niños con medicación', childIds: s.childrenWithMedicationIds }) : undefined}
                        />
                        <InsightRow
                            icon={<UserPlus className="w-4 h-4" />}
                            label="Altas sin contrato (walk-ins)"
                            value={s.walkIns}
                            type={s.walkIns > 0 ? 'warning' : 'success'}
                            onClick={s.walkIns > 0 ? () => setInsightModal({ title: 'Altas sin contrato (walk-ins)', childIds: s.walkInIds }) : undefined}
                        />
                        <InsightRow
                            icon={<Users2 className="w-4 h-4" />}
                            label="Familias con hermanos"
                            value={s.siblingsCount}
                            type="info"
                        />
                        <InsightRow
                            icon={<ShieldOff className="w-4 h-4" />}
                            label="Familias sin acceso al portal"
                            value={s.familiesWithoutPortal}
                            type={s.familiesWithoutPortal > 0 ? 'warning' : 'success'}
                        />
                        {s.peakWeek && (
                            <InsightRow
                                icon={<TrendingUp className="w-4 h-4" />}
                                label={`Semana pico: ${s.peakWeek.week_name} (${s.peakWeek.camp_name})`}
                                value={`${s.peakWeek.contracted} niños`}
                                type="info"
                            />
                        )}
                    </div>
                </div>
            </div>

            {/* ── Acciones rápidas ────────────────────────────────────────── */}
            <div className="card">
                <h2 className="text-base font-semibold text-gray-900 mb-4">Acciones rápidas</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                        { to: '/attendance', icon: <UserCheck className="w-7 h-7" />, label: 'Asistencia', color: 'text-blue-600 bg-blue-50 hover:bg-blue-100' },
                        { to: '/incidents/new', icon: <ClipboardList className="w-7 h-7" />, label: 'Nueva incidencia', color: 'text-purple-600 bg-purple-50 hover:bg-purple-100' },
                        { to: '/communications/new', icon: <ArrowRight className="w-7 h-7" />, label: 'Comunicar', color: 'text-green-600 bg-green-50 hover:bg-green-100' },
                        { to: '/import/google-forms', icon: <TrendingUp className="w-7 h-7" />, label: 'Importar Forms', color: 'text-amber-600 bg-amber-50 hover:bg-amber-100' },
                    ].map(a => (
                        <Link key={a.to} to={a.to}
                            className={`p-4 rounded-xl transition-colors text-center ${a.color}`}>
                            <div className="flex justify-center mb-2">{a.icon}</div>
                            <p className="text-sm font-medium">{a.label}</p>
                        </Link>
                    ))}
                </div>
            </div>

            {/* ── Modal de niños afectados por un insight ──────────────────── */}
            {insightModal && (
                <div
                    className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
                    onClick={() => setInsightModal(null)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between p-5 border-b border-gray-100">
                            <div>
                                <h3 className="font-semibold text-gray-900">{insightModal.title}</h3>
                                <p className="text-sm text-gray-500">{insightModal.childIds.length} niño{insightModal.childIds.length !== 1 ? 's' : ''}</p>
                            </div>
                            <button onClick={() => setInsightModal(null)} className="p-1.5 text-gray-400 hover:text-gray-600">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="overflow-y-auto divide-y divide-gray-50">
                            {insightModal.childIds.map(id => {
                                const child = children.find(c => c.id === id);
                                if (!child) return null;
                                return (
                                    <Link
                                        key={id}
                                        to={`/children/${id}`}
                                        className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50 transition-colors"
                                    >
                                        <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center text-sm font-bold text-blue-600 flex-shrink-0">
                                            {child.first_name?.charAt(0)}{child.last_name?.charAt(0)}
                                        </div>
                                        <span className="text-sm font-medium text-gray-900">{child.first_name} {child.last_name}</span>
                                        <ArrowRight className="w-4 h-4 text-gray-300 ml-auto" />
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function InsightRow({
    icon, label, value, type, link, onClick,
}: {
    icon: React.ReactNode;
    label: string;
    value: number | string;
    type: 'warning' | 'info' | 'success';
    link?: string;
    onClick?: () => void;
}) {
    const styles = {
        warning: 'bg-amber-50 text-amber-700 border-amber-100',
        info: 'bg-blue-50 text-blue-700 border-blue-100',
        success: 'bg-green-50 text-green-700 border-green-100',
    };
    const interactive = !!link || !!onClick;
    const inner = (
        <div className={`flex items-center justify-between p-2.5 rounded-lg border ${styles[type]} ${interactive ? 'cursor-pointer hover:opacity-80' : ''}`}>
            <div className="flex items-center gap-2">
                {icon}
                <span className="text-sm">{label}</span>
            </div>
            <span className="text-sm font-bold">{value}</span>
        </div>
    );
    if (link) return <Link to={link}>{inner}</Link>;
    if (onClick) return <button type="button" onClick={onClick} className="w-full text-left">{inner}</button>;
    return inner;
}
