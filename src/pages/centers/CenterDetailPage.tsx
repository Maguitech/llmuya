import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
    ArrowLeft,
    Pencil,
    Users,
    MapPin,
    Phone,
    Mail,
    Clock,
    AlertTriangle,
    Eye,
    EyeOff,
    Loader2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import {
    ACTIVITY_TYPES,
    OFFERED_ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import type { ActivityGroup, ActivityType } from '../../types';

/** Ficha de un centro: datos de contacto y toda su oferta del curso activo. */
export function CenterDetailPage() {
    const { id } = useParams<{ id: string }>();

    const center = useDataStore((s) => s.centers.find((c) => c.id === id));
    const activities = useDataStore((s) => s.activities);
    const staff = useDataStore((s) => s.staff);
    const staffAssignments = useDataStore((s) => s.staffAssignments);
    const getGroupsByCenter = useDataStore((s) => s.getGroupsByCenter);
    const getCurrentCourse = useDataStore((s) => s.getCurrentCourse);
    const updateActivityGroup = useDataStore((s) => s.updateActivityGroup);

    const [publishing, setPublishing] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const course = getCurrentCourse();
    const groups = useMemo(() => (id ? getGroupsByCenter(id) : []), [id, getGroupsByCenter]);

    /** Agrupamos por tipo para que la oferta se lea como en la marca. */
    const byType = useMemo(() => {
        const map = new Map<ActivityType, ActivityGroup[]>();
        for (const group of groups) {
            const type = activities.find((a) => a.id === group.activity_id)?.type ?? 'extraescolar';
            map.set(type, [...(map.get(type) ?? []), group]);
        }
        // Orden estable: el de los pilares de la marca.
        return [...map.entries()].sort(
            (a, b) =>
                OFFERED_ACTIVITY_TYPES.indexOf(a[0]) - OFFERED_ACTIVITY_TYPES.indexOf(b[0])
        );
    }, [groups, activities]);

    if (!center) {
        return (
            <div className="card text-center py-12">
                <p className="text-gray-500">Centro no encontrado.</p>
                <Link to="/app/centers" className="btn-secondary inline-flex mt-4">
                    Volver a centros
                </Link>
            </div>
        );
    }

    const totalEnrolled = groups.reduce((s, g) => s + (g.current_enrollment ?? 0), 0);
    const unpublished = groups.filter((g) => !g.is_published && g.status !== 'cancelled').length;

    /**
     * Un grupo se crea sin publicar: primero se le pone horario y precio, y
     * luego se saca a la web. Sin este interruptor los grupos quedaban
     * invisibles para siempre.
     */
    async function togglePublish(groupId: string, next: boolean) {
        setPublishing(groupId);
        setError(null);
        try {
            const { error: dbError } = await supabase
                .from('activity_groups')
                .update({ is_published: next })
                .eq('id', groupId);
            if (dbError) throw dbError;
            updateActivityGroup(groupId, { is_published: next });
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al cambiar la visibilidad');
        } finally {
            setPublishing(null);
        }
    }

    async function publishAll() {
        const pending = groups.filter((g) => !g.is_published && g.status !== 'cancelled');
        if (pending.length === 0) return;
        setPublishing('all');
        setError(null);
        try {
            const ids = pending.map((g) => g.id);
            const { error: dbError } = await supabase
                .from('activity_groups')
                .update({ is_published: true })
                .in('id', ids);
            if (dbError) throw dbError;
            ids.forEach((id) => updateActivityGroup(id, { is_published: true }));
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al publicar los grupos');
        } finally {
            setPublishing(null);
        }
    }

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                    <Link to="/app/centers" className="text-gray-400 hover:text-gray-600 mt-1">
                        <ArrowLeft className="w-5 h-5" />
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900">{center.name}</h1>
                        <p className="text-sm text-gray-500 mt-1">
                            {groups.length} grupo{groups.length === 1 ? '' : 's'} · {totalEnrolled}{' '}
                            inscrito{totalEnrolled === 1 ? '' : 's'}
                            {course && ` · ${course.name}`}
                        </p>
                    </div>
                </div>
                <Link to={`/app/centers/${center.id}/edit`} className="btn-secondary flex items-center gap-2">
                    <Pencil className="w-4 h-4" />
                    Editar centro
                </Link>
            </header>

            {/* Contacto */}
            <section className="card grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                {(center.address || center.city) && (
                    <InfoItem icon={MapPin} label="Dirección">
                        {[center.address, center.postal_code, center.city].filter(Boolean).join(', ')}
                    </InfoItem>
                )}
                {center.contact_phone && (
                    <InfoItem icon={Phone} label="Teléfono">
                        {center.contact_phone}
                    </InfoItem>
                )}
                {center.contact_email && (
                    <InfoItem icon={Mail} label="Email">
                        {center.contact_email}
                    </InfoItem>
                )}
                {(center.opening_time || center.closing_time) && (
                    <InfoItem icon={Clock} label="Horario del centro">
                        {formatTimeRange(center.opening_time, center.closing_time)}
                    </InfoItem>
                )}
            </section>

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {/* Aviso: sin publicar no se ve en la web ni en las páginas de SEO */}
            {unpublished > 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 flex flex-wrap items-center gap-3">
                    <EyeOff className="w-4 h-4 shrink-0 text-amber-600" />
                    <span className="text-sm text-amber-800 flex-1 min-w-52">
                        <strong>{unpublished}</strong> grupo{unpublished === 1 ? '' : 's'} sin
                        publicar. No aparecen en la web pública ni en el formulario de inscripción.
                    </span>
                    <button
                        className="btn-primary text-sm"
                        disabled={publishing !== null}
                        onClick={publishAll}
                    >
                        {publishing === 'all' ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            'Publicar todos'
                        )}
                    </button>
                </div>
            )}

            {/* Oferta */}
            {groups.length === 0 ? (
                <div className="card text-center py-12">
                    <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500 mb-1">
                        Este centro no tiene ninguna actividad este curso.
                    </p>
                    <p className="text-sm text-gray-400 mb-4">
                        Desde el catálogo puedes darlas de alta aquí y en el resto de centros a la vez.
                    </p>
                    <Link to="/app/activities" className="btn-primary inline-flex">
                        Ir al catálogo
                    </Link>
                </div>
            ) : (
                <div className="space-y-6">
                    {byType.map(([type, typeGroups]) => {
                        const meta = ACTIVITY_TYPES[type];
                        return (
                            <section key={type}>
                                <h2 className="flex items-center gap-2 font-semibold text-gray-900 mb-3">
                                    <span
                                        className="w-2.5 h-2.5 rounded-full"
                                        style={{ backgroundColor: meta.color }}
                                    />
                                    {meta.label}
                                    <span className="text-sm font-normal text-gray-400">
                                        ({typeGroups.length})
                                    </span>
                                </h2>

                                <div className="grid gap-3 md:grid-cols-2">
                                    {typeGroups.map((group) => {
                                        const activity = activities.find(
                                            (a) => a.id === group.activity_id
                                        );
                                        const monitors = staffAssignments
                                            .filter((a) => a.activity_group_id === group.id)
                                            .map((a) => staff.find((s) => s.id === a.staff_id))
                                            .filter(Boolean);
                                        const capacity = group.max_capacity ?? 0;
                                        const filled = group.current_enrollment ?? 0;
                                        const full = capacity > 0 && filled >= capacity;

                                        return (
                                            <article
                                                key={group.id}
                                                className={`card-hover ${
                                                    group.status === 'cancelled' ? 'opacity-60' : ''
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <h3 className="font-medium text-gray-900">
                                                        {group.name}
                                                    </h3>
                                                    {group.status === 'cancelled' && (
                                                        <span className="chip bg-red-50 text-red-700 shrink-0">
                                                            Cancelado
                                                        </span>
                                                    )}
                                                    {full && group.status !== 'cancelled' && (
                                                        <span className="chip bg-amber-50 text-amber-700 shrink-0">
                                                            Completo
                                                        </span>
                                                    )}
                                                </div>

                                                <p className="text-sm text-gray-600 mt-2">
                                                    {formatWeekdays(group.weekdays)} ·{' '}
                                                    {formatTimeRange(group.time_start, group.time_end)}
                                                    {group.room && ` · ${group.room}`}
                                                </p>

                                                <div className="flex items-center justify-between mt-3 text-sm">
                                                    <span className="flex items-center gap-1.5 text-gray-600">
                                                        <Users className="w-3.5 h-3.5 text-gray-400" />
                                                        {filled}
                                                        {capacity > 0 && ` / ${capacity}`}
                                                    </span>
                                                    <span className="font-medium text-gray-900">
                                                        {formatPrice(
                                                            group.price_month ??
                                                                activity?.default_price_month,
                                                            group.billing_mode ??
                                                                activity?.billing_mode ??
                                                                'monthly'
                                                        )}
                                                    </span>
                                                </div>

                                                <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-gray-100">
                                                    {monitors.length > 0 ? (
                                                        <p className="text-xs text-gray-500 truncate">
                                                            {monitors.map((m) => m!.full_name).join(', ')}
                                                        </p>
                                                    ) : (
                                                        <span className="text-xs text-gray-400">
                                                            Sin monitor asignado
                                                        </span>
                                                    )}
                                                    <button
                                                        onClick={() =>
                                                            togglePublish(
                                                                group.id,
                                                                !group.is_published
                                                            )
                                                        }
                                                        disabled={publishing !== null}
                                                        title={
                                                            group.is_published
                                                                ? 'Visible en la web — pulsa para ocultarlo'
                                                                : 'Oculto — pulsa para publicarlo'
                                                        }
                                                        className={`chip shrink-0 border transition-colors disabled:opacity-50 ${
                                                            group.is_published
                                                                ? 'bg-teal-50 text-teal-700 border-teal-200'
                                                                : 'bg-gray-100 text-gray-500 border-gray-200'
                                                        }`}
                                                    >
                                                        {publishing === group.id ? (
                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                        ) : group.is_published ? (
                                                            <Eye className="w-3 h-3" />
                                                        ) : (
                                                            <EyeOff className="w-3 h-3" />
                                                        )}
                                                        {group.is_published ? 'Publicado' : 'Oculto'}
                                                    </button>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

function InfoItem({
    icon: Icon,
    label,
    children,
}: {
    icon: typeof MapPin;
    label: string;
    children: React.ReactNode;
}) {
    return (
        <div>
            <dt className="text-xs text-gray-500 flex items-center gap-1.5 mb-1">
                <Icon className="w-3.5 h-3.5" />
                {label}
            </dt>
            <dd className="text-gray-900">{children}</dd>
        </div>
    );
}
