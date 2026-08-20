import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Users, Building2, Sparkles } from 'lucide-react';
import { useDataStore } from '../../stores/dataStore';
import { getAge } from '../../utils/ageUtils';
import { ACTIVITY_TYPES } from '../../lib/activityTypes';

/** Listado de niños con su centro y las actividades que hacen este curso. */
export function ChildrenListPage() {
    const children = useDataStore((s) => s.children);
    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const enrollments = useDataStore((s) => s.enrollments);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);

    const [search, setSearch] = useState('');
    const [centerFilter, setCenterFilter] = useState<string>('all');
    const [showInactive, setShowInactive] = useState(false);

    const course = getCurrentCourse();

    /** Actividades de cada niño en el curso activo, resueltas una sola vez. */
    const enrollmentsByChild = useMemo(() => {
        const map = new Map<string, { name: string; type: string }[]>();
        for (const e of enrollments) {
            if (course && e.course_id !== course.id) continue;
            if (e.status === 'cancelled') continue;
            const group = activityGroups.find((g) => g.id === e.activity_group_id);
            const activity = activities.find((a) => a.id === group?.activity_id);
            if (!activity) continue;
            map.set(e.child_id, [
                ...(map.get(e.child_id) ?? []),
                { name: activity.name, type: activity.type },
            ]);
        }
        return map;
    }, [enrollments, activityGroups, activities, course]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return children
            .filter((c) => showInactive || c.is_active)
            .filter((c) => centerFilter === 'all' || c.center_id === centerFilter)
            .filter(
                (c) =>
                    !q ||
                    `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) ||
                    (c.school ?? '').toLowerCase().includes(q) ||
                    (c.grade ?? '').toLowerCase().includes(q)
            )
            .sort((a, b) =>
                `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, 'es')
            );
    }, [children, search, centerFilter, showInactive]);

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Niños</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        {children.filter((c) => c.is_active).length} activos
                        {course && ` · ${course.name}`}
                    </p>
                </div>
                <Link to="/app/children/new" className="btn-primary flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Nuevo niño
                </Link>
            </header>

            <div className="card flex flex-wrap items-center gap-4">
                <div className="relative w-full sm:flex-1 sm:min-w-56">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        className="input pl-10"
                        placeholder="Buscar por nombre, escuela o curso…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <select
                    className="input w-auto"
                    value={centerFilter}
                    onChange={(e) => setCenterFilter(e.target.value)}
                >
                    <option value="all">Todos los centros</option>
                    {centers
                        .filter((c) => c.is_active)
                        .map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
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

            {filtered.length === 0 ? (
                <div className="card text-center py-12">
                    <Users className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                        {children.length === 0
                            ? 'Aún no hay niños dados de alta.'
                            : 'Ningún niño coincide con la búsqueda.'}
                    </p>
                    {children.length === 0 && (
                        <Link to="/app/children/new" className="btn-primary inline-flex mt-4">
                            Dar de alta el primero
                        </Link>
                    )}
                </div>
            ) : (
                <div className="card p-0 overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr className="text-left text-gray-500">
                                    <th className="px-4 py-3 font-medium">Nombre</th>
                                    <th className="px-4 py-3 font-medium">Edad</th>
                                    <th className="px-4 py-3 font-medium">Centro</th>
                                    <th className="px-4 py-3 font-medium">Curso escolar</th>
                                    <th className="px-4 py-3 font-medium">Actividades</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filtered.map((child) => {
                                    const center = centers.find((c) => c.id === child.center_id);
                                    const acts = enrollmentsByChild.get(child.id) ?? [];
                                    return (
                                        <tr
                                            key={child.id}
                                            className={`hover:bg-gray-50 ${child.is_active ? '' : 'opacity-60'}`}
                                        >
                                            <td className="px-4 py-3">
                                                <Link
                                                    to={`/app/children/${child.id}`}
                                                    className="font-medium text-gray-900 hover:underline"
                                                >
                                                    {child.last_name}, {child.first_name}
                                                </Link>
                                            </td>
                                            <td className="px-4 py-3 text-gray-600">
                                                {getAge(child.birth_date)} años
                                            </td>
                                            <td className="px-4 py-3 text-gray-600">
                                                {center ? (
                                                    <span className="flex items-center gap-1.5">
                                                        <Building2 className="w-3.5 h-3.5 text-gray-400" />
                                                        {center.name}
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-400">—</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-gray-600">
                                                {child.grade || '—'}
                                            </td>
                                            <td className="px-4 py-3">
                                                {acts.length === 0 ? (
                                                    <span className="text-gray-400">Sin actividades</span>
                                                ) : (
                                                    <div className="flex flex-wrap gap-1">
                                                        {acts.map((a, i) => {
                                                            const meta =
                                                                ACTIVITY_TYPES[
                                                                    a.type as keyof typeof ACTIVITY_TYPES
                                                                ];
                                                            return (
                                                                <span
                                                                    key={i}
                                                                    className={`chip ${meta.bg} ${meta.text}`}
                                                                >
                                                                    {a.name}
                                                                </span>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {children.length > 0 && activityGroups.length === 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800 flex gap-2">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                        No hay grupos de actividad este curso, así que no se puede inscribir a nadie.
                        Despliega alguna actividad desde el{' '}
                        <Link to="/app/activities" className="underline font-medium">
                            catálogo
                        </Link>
                        .
                    </span>
                </div>
            )}
        </div>
    );
}
