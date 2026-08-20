import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    MapPin,
    Calendar,
    Users,
    Plus,
    Search,
    Edit,
    Trash2,
    CheckCircle,
    XCircle,
    Tent,
    Loader2,
    AlertCircle,
    RefreshCw,
    TriangleAlert,
    X,

} from 'lucide-react';
import type { Camp } from '../../types';

// ── Impact counts fetched before showing the delete modal ──────────────────
interface CampImpact {
    enrollments: number;   // CASCADE → deleted
    groups: number;        // CASCADE → deleted
    weeks: number;         // CASCADE → deleted
    incidents: number;     // NO ACTION → orphaned (camp_id set to null or blocks)
    alerts: number;        // NO ACTION → orphaned
    enrollment_requests: number; // NO ACTION → orphaned
}

function DeleteCampModal({
    camp,
    onConfirm,
    onClose,
}: {
    camp: Camp;
    onConfirm: () => Promise<void>;
    onClose: () => void;
}) {
    const [impact, setImpact] = useState<CampImpact | null>(null);
    const [loading, setLoading] = useState(true);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const fetchImpact = async () => {
            const [enr, grp, wks, inc, alr, req] = await Promise.all([
                supabase.from('enrollments').select('id', { count: 'exact', head: true }).eq('camp_id', camp.id),
                supabase.from('groups').select('id', { count: 'exact', head: true }).eq('camp_id', camp.id),
                supabase.from('weeks').select('id', { count: 'exact', head: true }).eq('camp_id', camp.id),
                supabase.from('incidents').select('id', { count: 'exact', head: true }).eq('camp_id', camp.id),
                supabase.from('alerts').select('id', { count: 'exact', head: true }).eq('camp_id', camp.id),
                supabase.from('enrollment_requests').select('id', { count: 'exact', head: true }).eq('camp_id', camp.id),
            ]);
            setImpact({
                enrollments: enr.count ?? 0,
                groups: grp.count ?? 0,
                weeks: wks.count ?? 0,
                incidents: inc.count ?? 0,
                alerts: alr.count ?? 0,
                enrollment_requests: req.count ?? 0,
            });
            setLoading(false);
        };
        fetchImpact();
    }, [camp.id]);

    const hasOrphans = impact && (impact.incidents + impact.alerts + impact.enrollment_requests) > 0;
    const hasCascade = impact && (impact.enrollments + impact.groups + impact.weeks) > 0;

    const handleConfirm = async () => {
        setDeleting(true);
        setError('');
        try {
            await onConfirm();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al eliminar');
            setDeleting(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md animate-scaleIn">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-gray-100">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center">
                            <Trash2 className="w-5 h-5 text-red-600" />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-gray-900">Eliminar centro</h2>
                            <p className="text-sm text-gray-500 truncate max-w-[220px]">{camp.name}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 space-y-4">
                    {loading ? (
                        <div className="flex items-center justify-center py-8">
                            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                        </div>
                    ) : (
                        <>
                            {/* Cascade deletions */}
                            {hasCascade && (
                                <div className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-2">
                                    <p className="text-sm font-semibold text-red-800 flex items-center gap-2">
                                        <TriangleAlert className="w-4 h-4" />
                                        Se eliminarán automáticamente:
                                    </p>
                                    <ul className="text-sm text-red-700 space-y-1 ml-6 list-disc">
                                        {impact!.enrollments > 0 && (
                                            <li><strong>{impact!.enrollments}</strong> inscripción{impact!.enrollments !== 1 ? 'es' : ''} (y los niños asociados)</li>
                                        )}
                                        {impact!.groups > 0 && (
                                            <li><strong>{impact!.groups}</strong> grupo{impact!.groups !== 1 ? 's' : ''}</li>
                                        )}
                                        {impact!.weeks > 0 && (
                                            <li><strong>{impact!.weeks}</strong> semana{impact!.weeks !== 1 ? 's' : ''}</li>
                                        )}
                                    </ul>
                                </div>
                            )}

                            {/* Orphaned records */}
                            {hasOrphans && (
                                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                                    <p className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                                        <AlertCircle className="w-4 h-4" />
                                        Quedarán sin centro asignado:
                                    </p>
                                    <ul className="text-sm text-amber-700 space-y-1 ml-6 list-disc">
                                        {impact!.incidents > 0 && (
                                            <li><strong>{impact!.incidents}</strong> incidencia{impact!.incidents !== 1 ? 's' : ''}</li>
                                        )}
                                        {impact!.alerts > 0 && (
                                            <li><strong>{impact!.alerts}</strong> alerta{impact!.alerts !== 1 ? 's' : ''}</li>
                                        )}
                                        {impact!.enrollment_requests > 0 && (
                                            <li><strong>{impact!.enrollment_requests}</strong> solicitud{impact!.enrollment_requests !== 1 ? 'es' : ''} de inscripción</li>
                                        )}
                                    </ul>
                                </div>
                            )}

                            {/* Clean */}
                            {!hasCascade && !hasOrphans && (
                                <div className="p-4 bg-green-50 border border-green-200 rounded-xl">
                                    <p className="text-sm text-green-800 flex items-center gap-2">
                                        <CheckCircle className="w-4 h-4 text-green-600" />
                                        Este centro no tiene datos asociados. Se puede eliminar sin ningún impacto.
                                    </p>
                                </div>
                            )}

                            {error && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                                    {error}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="flex gap-3 px-6 pb-6">
                    <button onClick={onClose} disabled={deleting} className="btn-secondary flex-1">
                        Cancelar
                    </button>
                    <button
                        onClick={handleConfirm}
                        disabled={loading || deleting}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-medium rounded-xl transition-colors disabled:opacity-50"
                    >
                        {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                        {deleting ? 'Eliminando...' : 'Sí, eliminar'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export function CampsListPage() {
    const { t } = useTranslation();
    const { user, sessionReady } = useAuth();
    const { camps, setCamps, deleteCamp } = useDataStore();
    const navigate = useNavigate();
    const [searchTerm, setSearchTerm] = useState('');
    const [isLoading, setIsLoading] = useState(camps.length === 0);
    const [error, setError] = useState('');
    const [campToDelete, setCampToDelete] = useState<Camp | null>(null);

    // Background refresh from Supabase — store already has cached data
    useEffect(() => {
        if (!sessionReady || !user?.organization_id) return;

        let cancelled = false;
        const orgId = user.organization_id;

        supabase
            .from('camps')
            .select('*, seasons!inner(organization_id)')
            .eq('seasons.organization_id', orgId)
            .order('created_at', { ascending: false })
            .then(({ data, error: fetchError }) => {
                if (cancelled) return;
                if (fetchError) {
                    setError(fetchError.message);
                } else if (data) {
                    setCamps(data.map((c) => ({
                        id: c.id,
                        season_id: c.season_id,
                        name: c.name,
                        description: c.description,
                        location: c.location,
                        capacity: c.capacity,
                        current_enrollment: c.current_enrollment ?? 0,
                        age_min: c.age_min ?? 3,
                        age_max: c.age_max ?? 12,
                        start_date: c.start_date,
                        end_date: c.end_date,
                        is_active: c.is_active ?? true,
                        is_published: c.is_published ?? false,
                    })));
                }
                setIsLoading(false);
            });

        return () => { cancelled = true; };
    }, [sessionReady, user?.organization_id]);

    const filteredCamps = camps.filter(camp =>
        camp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        camp.location?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const handleDelete = async () => {
        if (!campToDelete) return;
        const { error: deleteError } = await supabase
            .from('camps')
            .delete()
            .eq('id', campToDelete.id);

        if (deleteError) throw new Error(deleteError.message);

        deleteCamp(campToDelete.id);
        setCampToDelete(null);
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{t('camps.title')}</h1>
                    <p className="text-gray-500">Administra los centros y sus configuraciones</p>
                </div>
                <Link to="/admin/camps/new" className="btn-primary inline-flex items-center gap-2">
                    <Plus className="w-5 h-5" />
                    Nueva Sede
                </Link>
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between text-red-700">
                    <div className="flex items-center gap-3">
                        <AlertCircle className="w-5 h-5 flex-shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button onClick={() => window.location.reload()} className="p-1 hover:bg-red-100 rounded">
                        <RefreshCw className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Search */}
            <div className="card">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por nombre o ubicación..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="input pl-10"
                    />
                </div>
            </div>

            {/* Loading */}
            {isLoading ? (
                <div className="flex items-center justify-center py-20">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
            ) : filteredCamps.length === 0 ? (
                <div className="card text-center py-12">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Tent className="w-8 h-8 text-gray-400" />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                        {searchTerm ? 'No se encontraron resultados' : 'No hay sedes registradas'}
                    </h3>
                    <p className="text-gray-500 mb-4">
                        {searchTerm
                            ? 'Prueba con otro término de búsqueda'
                            : 'Crea tu primera sede para empezar a gestionar las inscripciones'}
                    </p>
                    {!searchTerm && (
                        <Link to="/admin/camps/new" className="btn-primary inline-flex items-center gap-2">
                            <Plus className="w-5 h-5" />
                            {t('camps.create_btn')}
                        </Link>
                    )}
                </div>
            ) : (
                <div className="card divide-y divide-gray-100 p-0 overflow-hidden">
                    {filteredCamps.map((camp) => (
                        <CampRow
                            key={camp.id}
                            camp={camp}
                            onSelect={() => navigate(`/admin/camps/${camp.id}/detail`)}
                            onDelete={() => setCampToDelete(camp)}
                        />
                    ))}
                </div>
            )}

            {campToDelete && (
                <DeleteCampModal
                    camp={campToDelete}
                    onConfirm={handleDelete}
                    onClose={() => setCampToDelete(null)}
                />
            )}
        </div>
    );
}

function CampRow({ camp, onSelect, onDelete }: { camp: Camp; onSelect: () => void; onDelete: () => void }) {
    const isActive = camp.is_active;

    return (
        <div className="flex items-center gap-4 px-6 py-4 hover:bg-gray-50 transition-colors cursor-pointer" onClick={onSelect}>
            {/* Icon */}
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center flex-shrink-0">
                <Tent className="w-5 h-5 text-blue-600" />
            </div>

            {/* Name + location */}
            <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 truncate">{camp.name}</p>
                {camp.location && (
                    <p className="text-sm text-gray-500 flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                        {camp.location}
                    </p>
                )}
            </div>

            {/* Enrollment */}
            <div className="hidden sm:flex items-center gap-1.5 text-sm text-gray-600 w-32 flex-shrink-0">
                <Users className="w-4 h-4 text-gray-400" />
                {camp.current_enrollment} / {camp.capacity ?? '∞'}
            </div>

            {/* Dates */}
            {camp.start_date && camp.end_date && (
                <div className="hidden md:flex items-center gap-1.5 text-sm text-gray-600 w-44 flex-shrink-0">
                    <Calendar className="w-4 h-4 text-gray-400" />
                    {new Date(camp.start_date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                    {' – '}
                    {new Date(camp.end_date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                </div>
            )}

            {/* Status badge */}
            <div className={`hidden sm:flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${
                isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
            }`}>
                {isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                {isActive ? 'Activo' : 'Inactivo'}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                <Link
                    to={`/admin/camps/${camp.id}`}
                    className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Editar"
                >
                    <Edit className="w-4 h-4" />
                </Link>
                <button
                    onClick={onDelete}
                    className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Eliminar"
                >
                    <Trash2 className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}
