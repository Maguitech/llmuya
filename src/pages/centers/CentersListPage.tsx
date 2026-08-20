import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Building2, Users, CalendarDays, MapPin } from 'lucide-react';
import { useDataStore } from '../../stores/dataStore';
import { ACTIVITY_TYPES } from '../../lib/activityTypes';

/** Listado de centros donde Llumya imparte actividades. */
export function CentersListPage() {
    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const getGroupsByCenter = useDataStore((s) => s.getGroupsByCenter);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const [search, setSearch] = useState('');
    const [showInactive, setShowInactive] = useState(false);

    const course = getCurrentCourse();

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return centers
            .filter((c) => showInactive || c.is_active)
            .filter(
                (c) =>
                    !q ||
                    c.name.toLowerCase().includes(q) ||
                    (c.city ?? '').toLowerCase().includes(q) ||
                    (c.code ?? '').toLowerCase().includes(q)
            )
            .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }, [centers, search, showInactive]);

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Centros</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        {centers.filter((c) => c.is_active).length} activos
                        {course && ` · ${course.name}`}
                    </p>
                </div>
                <Link to="/app/centers/new" className="btn-primary flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Nuevo centro
                </Link>
            </header>

            <div className="card flex flex-wrap items-center gap-4">
                <div className="relative w-full sm:flex-1 sm:min-w-56">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        className="input pl-10"
                        placeholder="Buscar por nombre, código o población…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={showInactive}
                        onChange={(e) => setShowInactive(e.target.checked)}
                    />
                    Mostrar inactivos
                </label>
            </div>

            {filtered.length === 0 ? (
                <div className="card text-center py-12">
                    <Building2 className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                        {centers.length === 0
                            ? 'Aún no hay centros dados de alta.'
                            : 'Ningún centro coincide con la búsqueda.'}
                    </p>
                    {centers.length === 0 && (
                        <Link to="/app/centers/new" className="btn-primary inline-flex mt-4">
                            Crear el primero
                        </Link>
                    )}
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filtered.map((center) => {
                        const groups = getGroupsByCenter(center.id);
                        const enrolled = groups.reduce((s, g) => s + (g.current_enrollment ?? 0), 0);

                        // Tipos de actividad presentes en el centro, para dar
                        // una lectura rápida de la oferta.
                        const types = [
                            ...new Set(
                                groups
                                    .map((g) => activities.find((a) => a.id === g.activity_id)?.type)
                                    .filter((t): t is NonNullable<typeof t> => Boolean(t))
                            ),
                        ];

                        return (
                            <Link
                                key={center.id}
                                to={`/app/centers/${center.id}`}
                                className={`card-hover block ${center.is_active ? '' : 'opacity-60'}`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <h2 className="font-semibold text-gray-900">{center.name}</h2>
                                    {!center.is_active && (
                                        <span className="chip bg-gray-100 text-gray-500 shrink-0">
                                            Inactivo
                                        </span>
                                    )}
                                </div>

                                {(center.city || center.address) && (
                                    <p className="text-sm text-gray-500 flex items-center gap-1.5 mt-1">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">{center.city || center.address}</span>
                                    </p>
                                )}

                                <dl className="grid grid-cols-2 gap-2 mt-4">
                                    <div className="text-center">
                                        <dd className="font-semibold text-gray-900 flex items-center justify-center gap-1">
                                            <CalendarDays className="w-3.5 h-3.5 text-gray-400" />
                                            {groups.length}
                                        </dd>
                                        <dt className="text-xs text-gray-500">
                                            grupo{groups.length === 1 ? '' : 's'}
                                        </dt>
                                    </div>
                                    <div className="text-center">
                                        <dd className="font-semibold text-gray-900 flex items-center justify-center gap-1">
                                            <Users className="w-3.5 h-3.5 text-gray-400" />
                                            {enrolled}
                                        </dd>
                                        <dt className="text-xs text-gray-500">inscritos</dt>
                                    </div>
                                </dl>

                                {types.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-4 pt-4 border-t border-gray-100">
                                        {types.map((type) => (
                                            <span
                                                key={type}
                                                className={`chip ${ACTIVITY_TYPES[type].bg} ${ACTIVITY_TYPES[type].text}`}
                                            >
                                                {ACTIVITY_TYPES[type].label}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
