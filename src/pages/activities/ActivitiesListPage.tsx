import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Plus,
    Search,
    Building2,
    Users,
    Rocket,
    MinusCircle,
    Pencil,
    Sparkles,
} from 'lucide-react';
import { useDataStore } from '../../stores/dataStore';
import { DeployActivityModal } from '../../components/activities/DeployActivityModal';
import {
    ACTIVITY_TYPES,
    OFFERED_ACTIVITY_TYPES,
    BILLING_MODES,
    formatPrice,
} from '../../lib/activityTypes';
import type { Activity, ActivityType } from '../../types';

/**
 * Catálogo global de Llumya. Cada fila es una actividad ofertable; desde aquí
 * se da de alta o de baja en los centros de forma masiva, que es la operación
 * que más se repite al montar el curso.
 */
export function ActivitiesListPage() {
    const activities = useDataStore((s) => s.activities);
    const getGroupsByActivity = useDataStore((s) => s.getGroupsByActivity);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);
    const centers = useDataStore((s) => s.centers);

    const [search, setSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState<ActivityType | 'all'>('all');
    const [showInactive, setShowInactive] = useState(false);
    const [modal, setModal] = useState<{ activity: Activity; mode: 'deploy' | 'withdraw' } | null>(null);

    const course = getCurrentCourse();
    const activeCenters = centers.filter((c) => c.is_active).length;

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return activities
            .filter((a) => showInactive || a.is_active)
            .filter((a) => typeFilter === 'all' || a.type === typeFilter)
            .filter(
                (a) =>
                    !q ||
                    a.name.toLowerCase().includes(q) ||
                    a.code.toLowerCase().includes(q) ||
                    (a.category ?? '').toLowerCase().includes(q)
            )
            .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es'));
    }, [activities, search, typeFilter, showInactive]);

    /** Recuento de centros y niños por actividad en el curso activo. */
    const stats = useMemo(() => {
        const map = new Map<string, { centers: number; enrolled: number; groups: number }>();
        for (const activity of activities) {
            const groups = getGroupsByActivity(activity.id);
            map.set(activity.id, {
                centers: new Set(groups.map((g) => g.center_id)).size,
                enrolled: groups.reduce((sum, g) => sum + (g.current_enrollment ?? 0), 0),
                groups: groups.length,
            });
        }
        return map;
    }, [activities, getGroupsByActivity]);

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Catálogo de actividades</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        {activities.filter((a) => a.is_active).length} activas ·{' '}
                        {activeCenters} centro{activeCenters === 1 ? '' : 's'}
                        {course && ` · ${course.name}`}
                    </p>
                </div>
                <Link to="/app/activities/new" className="btn-primary flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Nueva actividad
                </Link>
            </header>

            {!course && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
                    No hay curso activo. Los recuentos por centro y el alta masiva necesitan un curso
                    marcado como actual en{' '}
                    <Link to="/app/admin/courses" className="underline font-medium">
                        Cursos
                    </Link>
                    .
                </div>
            )}

            {/* Filtros */}
            <div className="card space-y-4">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        type="text"
                        className="input pl-10"
                        placeholder="Buscar por nombre, código o categoría…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <TypeChip
                        label="Todas"
                        active={typeFilter === 'all'}
                        onClick={() => setTypeFilter('all')}
                    />
                    {OFFERED_ACTIVITY_TYPES.map((type) => (
                        <TypeChip
                            key={type}
                            label={ACTIVITY_TYPES[type].label}
                            color={ACTIVITY_TYPES[type].color}
                            active={typeFilter === type}
                            onClick={() => setTypeFilter(type)}
                        />
                    ))}
                    <label className="ml-auto flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={showInactive}
                            onChange={(e) => setShowInactive(e.target.checked)}
                        />
                        Mostrar inactivas
                    </label>
                </div>
            </div>

            {/* Listado */}
            {filtered.length === 0 ? (
                <div className="card text-center py-12">
                    <Sparkles className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                        {activities.length === 0
                            ? 'Aún no hay actividades en el catálogo.'
                            : 'Ninguna actividad coincide con el filtro.'}
                    </p>
                    {activities.length === 0 && (
                        <Link to="/app/activities/new" className="btn-primary inline-flex mt-4">
                            Crear la primera
                        </Link>
                    )}
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filtered.map((activity) => {
                        const meta = ACTIVITY_TYPES[activity.type];
                        const s = stats.get(activity.id) ?? { centers: 0, enrolled: 0, groups: 0 };
                        const price =
                            activity.billing_mode === 'monthly'
                                ? activity.default_price_month
                                : activity.billing_mode === 'quarterly'
                                  ? activity.default_price_quarter
                                  : activity.billing_mode === 'per_session'
                                    ? activity.default_price_session
                                    : activity.default_price_one_off;

                        return (
                            <article
                                key={activity.id}
                                className={`card-hover flex flex-col ${activity.is_active ? '' : 'opacity-60'}`}
                            >
                                <div className="flex items-start gap-3">
                                    <span
                                        className="w-1.5 self-stretch rounded-full shrink-0"
                                        style={{ backgroundColor: activity.color ?? meta.color }}
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-start justify-between gap-2">
                                            <h2 className="font-semibold text-gray-900 truncate">
                                                {activity.name}
                                            </h2>
                                            <Link
                                                to={`/app/activities/${activity.id}`}
                                                className="text-gray-400 hover:text-gray-600 shrink-0"
                                                aria-label="Editar"
                                            >
                                                <Pencil className="w-4 h-4" />
                                            </Link>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                            <span className={`chip ${meta.bg} ${meta.text}`}>
                                                {meta.label}
                                            </span>
                                            {activity.category && (
                                                <span className="text-xs text-gray-500">
                                                    {activity.category}
                                                </span>
                                            )}
                                            {!activity.is_active && (
                                                <span className="chip bg-gray-100 text-gray-500">
                                                    Inactiva
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <dl className="grid grid-cols-3 gap-2 mt-4 text-center">
                                    <Stat icon={Building2} value={s.centers} label="centros" />
                                    <Stat icon={Users} value={s.enrolled} label="inscritos" />
                                    <div>
                                        <dd className="font-semibold text-gray-900 text-sm">
                                            {formatPrice(price, activity.billing_mode)}
                                        </dd>
                                        <dt className="text-xs text-gray-500">
                                            {BILLING_MODES[activity.billing_mode].label}
                                        </dt>
                                    </div>
                                </dl>

                                <div className="flex gap-2 mt-4 pt-4 border-t border-gray-100">
                                    <button
                                        className="btn-accent flex-1 text-sm flex items-center justify-center gap-1.5"
                                        onClick={() => setModal({ activity, mode: 'deploy' })}
                                        title="Dar de alta esta actividad en varios centros a la vez"
                                    >
                                        <Rocket className="w-4 h-4" />
                                        Alta en centros
                                    </button>
                                    <button
                                        className="btn-secondary text-sm flex items-center justify-center gap-1.5 disabled:opacity-40"
                                        disabled={s.centers === 0}
                                        onClick={() => setModal({ activity, mode: 'withdraw' })}
                                        title="Retirar esta actividad de centros"
                                    >
                                        <MinusCircle className="w-4 h-4" />
                                        Retirar
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {modal && (
                <DeployActivityModal
                    activity={modal.activity}
                    mode={modal.mode}
                    onClose={() => setModal(null)}
                />
            )}
        </div>
    );
}

function TypeChip({
    label,
    color,
    active,
    onClick,
}: {
    label: string;
    color?: string;
    active: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`chip border transition-colors ${
                active ? 'text-white border-transparent' : 'bg-white text-gray-600 border-gray-300'
            }`}
            style={active ? { backgroundColor: color ?? 'var(--llumya-navy)' } : undefined}
        >
            {color && !active && (
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
            )}
            {label}
        </button>
    );
}

function Stat({
    icon: Icon,
    value,
    label,
}: {
    icon: typeof Building2;
    value: number;
    label: string;
}) {
    return (
        <div>
            <dd className="font-semibold text-gray-900 text-sm flex items-center justify-center gap-1">
                <Icon className="w-3.5 h-3.5 text-gray-400" />
                {value}
            </dd>
            <dt className="text-xs text-gray-500">{label}</dt>
        </div>
    );
}
