import { Link } from 'react-router-dom';
import { Building2, Sparkles, Users, CalendarDays } from 'lucide-react';
import { useDataStore } from '../../stores/dataStore';
import { ACTIVITY_TYPES, OFFERED_ACTIVITY_TYPES } from '../../lib/activityTypes';

/** Panel de entrada: estado de la oferta del curso activo. */
export function DashboardPage() {
    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const course = getCurrentCourse();
    const groups = course
        ? activityGroups.filter((g) => g.course_id === course.id)
        : activityGroups;
    const enrolled = groups.reduce((s, g) => s + (g.current_enrollment ?? 0), 0);

    const byType = OFFERED_ACTIVITY_TYPES.map((type) => {
        const ids = new Set(activities.filter((a) => a.type === type).map((a) => a.id));
        const typeGroups = groups.filter((g) => ids.has(g.activity_id));
        return {
            type,
            groups: typeGroups.length,
            enrolled: typeGroups.reduce((s, g) => s + (g.current_enrollment ?? 0), 0),
        };
    }).filter((row) => row.groups > 0);

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-2xl font-bold text-gray-900">Panel</h1>
                <p className="text-sm text-gray-500 mt-1">
                    {course ? course.name : 'Sin curso activo'}
                </p>
            </header>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    icon={Building2}
                    value={centers.filter((c) => c.is_active).length}
                    label="Centros activos"
                    to="/app/centers"
                />
                <StatCard
                    icon={Sparkles}
                    value={activities.filter((a) => a.is_active).length}
                    label="Actividades en catálogo"
                    to="/app/activities"
                />
                <StatCard icon={CalendarDays} value={groups.length} label="Grupos este curso" />
                <StatCard icon={Users} value={enrolled} label="Inscripciones" />
            </div>

            {byType.length > 0 && (
                <section className="card">
                    <h2 className="font-semibold text-gray-900 mb-4">Oferta por tipo</h2>
                    <ul className="space-y-3">
                        {byType.map(({ type, groups: g, enrolled: e }) => {
                            const meta = ACTIVITY_TYPES[type];
                            return (
                                <li key={type} className="flex items-center gap-3">
                                    <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: meta.color }}
                                    />
                                    <span className="flex-1 text-sm text-gray-700">{meta.label}</span>
                                    <span className="text-sm text-gray-500">
                                        {g} grupo{g === 1 ? '' : 's'}
                                    </span>
                                    <span className="text-sm font-medium text-gray-900 w-20 text-right">
                                        {e} niños
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            {centers.length === 0 && activities.length === 0 && (
                <section className="card text-center py-12">
                    <h2 className="font-semibold text-gray-900 mb-2">Empieza por aquí</h2>
                    <p className="text-sm text-gray-500 mb-6 max-w-md mx-auto">
                        Da de alta los centros donde trabaja Llumya y crea el catálogo de actividades.
                        Después podrás desplegar cada actividad en todos los centros de una vez.
                    </p>
                    <div className="flex gap-3 justify-center">
                        <Link to="/app/centers/new" className="btn-primary">
                            Crear un centro
                        </Link>
                        <Link to="/app/activities/new" className="btn-secondary">
                            Crear una actividad
                        </Link>
                    </div>
                </section>
            )}
        </div>
    );
}

function StatCard({
    icon: Icon,
    value,
    label,
    to,
}: {
    icon: typeof Building2;
    value: number;
    label: string;
    to?: string;
}) {
    const body = (
        <>
            <Icon className="w-5 h-5 text-gray-400 mb-3" />
            <p className="text-3xl font-bold text-gray-900">{value}</p>
            <p className="text-sm text-gray-500 mt-1">{label}</p>
        </>
    );
    return to ? (
        <Link to={to} className="card-hover block">
            {body}
        </Link>
    ) : (
        <div className="card">{body}</div>
    );
}
