import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import {
    Search,
    Plus,
    ChevronRight,
    Loader2,
    AlertCircle,
    RefreshCw,
    UserPlus,
    Building2,
    Mail,
    CheckSquare,
    Square,
    Send,
    X,
    CheckCircle2,
    ChevronDown,
    Edit,
} from 'lucide-react';
import type { Child, Family } from '../../types';

interface BulkProgress {
    phase: 'idle' | 'running' | 'done';
    total: number;
    sent: number;
    skippedNoEmail: number;
    skippedAlreadyActive: number;
    errors: number;
}

export function ChildrenListPage() {
    const { t } = useTranslation();
    const { user, sessionReady } = useAuth();
    const {
        children, childMedicalInfo, enrollments, camps, groups,
        setChildren, setEnrollments, setFamilies, setChildFamilies, updateFamily,
        setBulkChildMedicalInfo, getFamiliesByChildId,
    } = useDataStore();

    const scope = useAttendanceScope();
    const isAdmin = scope.mode === 'admin';

    const [searchTerm, setSearchTerm] = useState('');
    const [campFilter, setCampFilter] = useState('');
    const [groupFilter, setGroupFilter] = useState('');
    const [isLoading, setIsLoading] = useState(children.length === 0);
    const [error, setError] = useState('');

    // Invite mode
    const [inviteMode, setInviteMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkProgress, setBulkProgress] = useState<BulkProgress>({
        phase: 'idle', total: 0, sent: 0, skippedNoEmail: 0, skippedAlreadyActive: 0, errors: 0,
    });

    const canInvite = isAdmin;

    // For monitors: only children enrolled in their camps/groups
    const scopedChildren = useMemo(() => {
        if (isAdmin) return children;
        return children.filter(child => {
            const childEnrollments = enrollments.filter(e => e.child_id === child.id && e.status !== 'cancelled');
            return childEnrollments.some(e =>
                scope.campIds.includes(e.camp_id) &&
                (scope.visibleGroupIds === null || (e.group_id != null && scope.visibleGroupIds.includes(e.group_id)))
            );
        });
    }, [children, enrollments, scope, isAdmin]);

    // Camps visible to this user
    const visibleCamps = useMemo(
        () => isAdmin ? camps : camps.filter(c => scope.campIds.includes(c.id)),
        [camps, scope, isAdmin]
    );

    // Background refresh from Supabase
    useEffect(() => {
        if (!sessionReady || !user?.organization_id) return;

        let cancelled = false;
        const orgId = user.organization_id;

        Promise.all([
            supabase.from('children').select('*').eq('organization_id', orgId).order('first_name', { ascending: true }),
            supabase.from('enrollments').select('*').eq('organization_id', orgId),
            supabase.from('families').select('*').eq('organization_id', orgId),
            supabase.from('children_families').select('*'),
            supabase.from('child_medical_info').select('*'),
        ]).then(([childrenRes, enrollmentsRes, familiesRes, childFamiliesRes, medRes]) => {
            if (cancelled) return;

            if (childrenRes.error) {
                setError(childrenRes.error.message);
            } else if (childrenRes.data) {
                setChildren(childrenRes.data);
            }

            if (!enrollmentsRes.error && enrollmentsRes.data) setEnrollments(enrollmentsRes.data);
            if (!familiesRes.error && familiesRes.data) setFamilies(familiesRes.data as Family[]);
            if (!childFamiliesRes.error && childFamiliesRes.data) setChildFamilies(childFamiliesRes.data);
            if (!medRes.error && medRes.data) setBulkChildMedicalInfo(medRes.data as import('../../types').ChildMedicalInfo[]);

            setIsLoading(false);
        });

        return () => { cancelled = true; };
    }, [sessionReady, user?.organization_id]);

    // Groups filtered by selected camp (only visible camps for monitors)
    const groupsForCamp = campFilter
        ? groups.filter(g => {
            if (g.camp_id !== campFilter) return false;
            if (!isAdmin && scope.visibleGroupIds !== null) return scope.visibleGroupIds.includes(g.id);
            return true;
        })
        : [];

    // Filter children (from already-scoped list)
    const filteredChildren = scopedChildren.filter(child => {
        const fullName = `${child.first_name} ${child.last_name}`.toLowerCase();
        if (!fullName.includes(searchTerm.toLowerCase())) return false;

        if (campFilter) {
            const childEnrollments = enrollments.filter(e => e.child_id === child.id && e.status !== 'cancelled');
            const inCamp = childEnrollments.some(e => e.camp_id === campFilter);
            if (!inCamp) return false;

            if (groupFilter) {
                const inGroup = childEnrollments.some(e => e.camp_id === campFilter && e.group_id === groupFilter);
                if (!inGroup) return false;
            }
        }

        return true;
    });

    const hasAllergies = (childId: string): boolean => {
        const info = childMedicalInfo[childId];
        return !!(info?.allergies && info.allergies.length > 0);
    };

    const hasMedication = (childId: string): boolean => {
        const info = childMedicalInfo[childId];
        return !!(info?.medications && info.medications.length > 0);
    };

    const getChildEnrollments = (childId: string) =>
        enrollments.filter(e => e.child_id === childId && e.status !== 'cancelled');

    const getCampName = (campId: string) =>
        camps.find(c => c.id === campId)?.name || 'Centro';

    // ── Invite mode helpers ────────────────────────────────────────────────────
    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const selectAll = () => {
        setSelectedIds(new Set(filteredChildren.map(c => c.id)));
    };

    const clearSelection = () => setSelectedIds(new Set());

    const exitInviteMode = () => {
        setInviteMode(false);
        setSelectedIds(new Set());
        setBulkProgress({ phase: 'idle', total: 0, sent: 0, skippedNoEmail: 0, skippedAlreadyActive: 0, errors: 0 });
    };

    const handleBulkInvite = async () => {
        if (!user?.organization_id) return;

        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;

        const targets = children.filter(c => selectedIds.has(c.id));
        const progress: BulkProgress = {
            phase: 'running',
            total: targets.length,
            sent: 0,
            skippedNoEmail: 0,
            skippedAlreadyActive: 0,
            errors: 0,
        };
        setBulkProgress({ ...progress });

        for (const child of targets) {
            const family = getFamiliesByChildId(child.id).find(f => f.email);

            if (!family?.email) {
                progress.skippedNoEmail++;
                setBulkProgress({ ...progress });
                continue;
            }

            if (family.portal_access_enabled) {
                progress.skippedAlreadyActive++;
                setBulkProgress({ ...progress });
                continue;
            }

            try {
                const res = await fetch(
                    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invite-user`,
                    {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                            email: family.email,
                            role: 'parent',
                            full_name: family.primary_contact_name,
                            organization_id: user.organization_id,
                            family_id: family.id,
                        }),
                    }
                );
                const json = await res.json();
                if (json.success) {
                    updateFamily(family.id, { user_id: json.user_id, portal_access_enabled: true });
                    progress.sent++;
                } else {
                    progress.errors++;
                }
            } catch {
                progress.errors++;
            }

            setBulkProgress({ ...progress });
            await new Promise(r => setTimeout(r, 150)); // avoid SMTP rate limit
        }

        setBulkProgress({ ...progress, phase: 'done' });
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{t('children.title')}</h1>
                    <p className="text-gray-500">
                        {scopedChildren.length} niño{scopedChildren.length !== 1 ? 's' : ''}
                        {!isAdmin && scope.contextLabel ? ` · ${scope.contextLabel}` : ' registrados'}
                    </p>
                </div>
                {isAdmin && (
                    <div className="flex gap-2 flex-wrap">
                        {canInvite && !inviteMode && (
                            <button
                                onClick={() => setInviteMode(true)}
                                className="btn-secondary inline-flex items-center gap-2"
                            >
                                <Mail className="w-5 h-5" />
                                Enviar invitaciones
                            </button>
                        )}
                        <Link to="/children/new" className="btn-primary inline-flex items-center gap-2">
                            <UserPlus className="w-5 h-5" />
                            Nuevo Niño
                        </Link>
                        <Link to="/import/google-forms" className="btn-secondary inline-flex items-center gap-2">
                            <Plus className="w-5 h-5" />
                            Importar Forms
                        </Link>
                    </div>
                )}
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

            {/* Search and filters */}
            <div className="card space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                    {/* Name search */}
                    <div className="flex-1 relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Buscar por nombre..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="input pl-10"
                        />
                    </div>

                    {/* Camp filter */}
                    <div className="relative sm:w-52">
                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <select
                            value={campFilter}
                            onChange={(e) => { setCampFilter(e.target.value); setGroupFilter(''); }}
                            className="input pl-9 pr-8 appearance-none"
                        >
                            <option value="">Todos los centros</option>
                            {visibleCamps.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                    </div>

                    {/* Group filter */}
                    <div className="relative sm:w-44">
                        <select
                            value={groupFilter}
                            onChange={(e) => setGroupFilter(e.target.value)}
                            className="input pr-8 appearance-none"
                            disabled={!campFilter || groupsForCamp.length === 0}
                        >
                            <option value="">Todos los grupos</option>
                            {groupsForCamp.map(g => (
                                <option key={g.id} value={g.id}>{g.name}</option>
                            ))}
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                    </div>

                </div>

                {/* Active filters summary */}
                {(campFilter || groupFilter || searchTerm) && (
                    <p className="text-sm text-gray-500">
                        Mostrando <strong>{filteredChildren.length}</strong> niños
                        {campFilter && <> en <strong>{camps.find(c => c.id === campFilter)?.name}</strong></>}
                        {groupFilter && <> · grupo <strong>{groups.find(g => g.id === groupFilter)?.name}</strong></>}
                    </p>
                )}
            </div>

            {/* Loading */}
            {isLoading ? (
                <div className="flex items-center justify-center py-20">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
            ) : filteredChildren.length === 0 ? (
                <div className="card text-center py-12">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Search className="w-8 h-8 text-gray-400" />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                        {searchTerm || campFilter ? 'No se encontraron resultados' : 'No hay niños registrados'}
                    </h3>
                    <p className="text-gray-500 mb-4">
                        {searchTerm || campFilter
                            ? 'Prueba con otros filtros'
                            : isAdmin
                                ? 'Crea un niño manualmente o importa un archivo Excel'
                                : 'No hay niños asignados a tu centro esta semana'}
                    </p>
                    {isAdmin && !searchTerm && !campFilter && (
                        <div className="flex justify-center gap-3">
                            <Link to="/children/new" className="btn-primary inline-flex items-center gap-2">
                                <UserPlus className="w-5 h-5" />Nuevo Niño
                            </Link>
                            <Link to="/import/google-forms" className="btn-secondary inline-flex items-center gap-2">
                                <Plus className="w-5 h-5" />Importar Forms
                            </Link>
                        </div>
                    )}
                </div>
            ) : (
                <div className="card divide-y divide-gray-100 p-0 overflow-hidden">
                    {filteredChildren.map((child) => (
                        <ChildRow
                            key={child.id}
                            child={child}
                            hasAllergies={hasAllergies(child.id)}
                            hasMedication={hasMedication(child.id)}
                            enrollments={getChildEnrollments(child.id)}
                            getCampName={getCampName}
                            inviteMode={inviteMode}
                            isSelected={selectedIds.has(child.id)}
                            onToggle={() => toggleSelect(child.id)}
                            canEdit={isAdmin}
                        />
                    ))}
                </div>
            )}

            {/* ── Bulk invite toolbar ────────────────────────────────────────── */}
            {inviteMode && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-xl px-4">
                    <div className="bg-gray-900 text-white rounded-2xl shadow-2xl px-5 py-4 flex items-center gap-4">
                        <span className="text-sm font-medium flex-1">
                            {selectedIds.size === 0
                                ? 'Selecciona niños para invitar a sus familias'
                                : `${selectedIds.size} seleccionado${selectedIds.size !== 1 ? 's' : ''}`}
                        </span>
                        <button
                            onClick={selectAll}
                            className="text-xs text-gray-300 hover:text-white flex items-center gap-1 whitespace-nowrap"
                        >
                            <CheckSquare className="w-4 h-4" />
                            Todos ({filteredChildren.length})
                        </button>
                        {selectedIds.size > 0 && (
                            <button
                                onClick={clearSelection}
                                className="text-xs text-gray-400 hover:text-white"
                            >
                                <Square className="w-4 h-4" />
                            </button>
                        )}
                        <button
                            onClick={handleBulkInvite}
                            disabled={selectedIds.size === 0 || bulkProgress.phase === 'running'}
                            className="btn-primary text-sm inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
                        >
                            {bulkProgress.phase === 'running'
                                ? <><Loader2 className="w-4 h-4 animate-spin" />Enviando...</>
                                : <><Send className="w-4 h-4" />Enviar invitaciones</>}
                        </button>
                        <button onClick={exitInviteMode} className="text-gray-400 hover:text-white">
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>
            )}

            {/* ── Bulk progress modal ────────────────────────────────────────── */}
            {(bulkProgress.phase === 'running' || bulkProgress.phase === 'done') && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
                        {bulkProgress.phase === 'running' ? (
                            <>
                                <div className="flex items-center gap-3 mb-4">
                                    <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                                    <h3 className="font-semibold text-gray-900">Enviando invitaciones...</h3>
                                </div>
                                <div className="w-full bg-gray-200 rounded-full h-2 mb-3">
                                    <div
                                        className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                                        style={{ width: `${bulkProgress.total > 0 ? (bulkProgress.sent / bulkProgress.total) * 100 : 0}%` }}
                                    />
                                </div>
                                <p className="text-sm text-gray-600">
                                    {bulkProgress.sent} de {bulkProgress.total} enviadas
                                </p>
                            </>
                        ) : (
                            <>
                                <div className="flex items-center gap-3 mb-6">
                                    <CheckCircle2 className="w-7 h-7 text-green-600" />
                                    <h3 className="font-semibold text-gray-900 text-lg">Proceso completado</h3>
                                </div>
                                <div className="space-y-3 mb-6">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-600">Invitaciones enviadas</span>
                                        <span className="font-semibold text-green-700">{bulkProgress.sent}</span>
                                    </div>
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-600">Ya tenían acceso activo</span>
                                        <span className="font-semibold text-gray-500">{bulkProgress.skippedAlreadyActive}</span>
                                    </div>
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-600">Sin email (saltados)</span>
                                        <span className="font-semibold text-gray-500">{bulkProgress.skippedNoEmail}</span>
                                    </div>
                                    {bulkProgress.errors > 0 && (
                                        <div className="flex justify-between text-sm">
                                            <span className="text-gray-600">Errores</span>
                                            <span className="font-semibold text-red-600">{bulkProgress.errors}</span>
                                        </div>
                                    )}
                                </div>
                                <button onClick={exitInviteMode} className="btn-primary w-full">
                                    Cerrar
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

function ChildRow({ child, hasAllergies, hasMedication, enrollments, getCampName, inviteMode, isSelected, onToggle, canEdit }: {
    child: Child;
    hasAllergies: boolean;
    hasMedication: boolean;
    enrollments: { camp_id: string; status: string }[];
    getCampName: (id: string) => string;
    inviteMode: boolean;
    isSelected: boolean;
    onToggle: () => void;
    canEdit: boolean;
}) {
    if (inviteMode) {
        return (
            <div
                onClick={onToggle}
                className={`flex items-center gap-4 px-6 py-4 cursor-pointer select-none transition-colors ${isSelected ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
            >
                {isSelected
                    ? <CheckSquare className="w-5 h-5 text-blue-600 flex-shrink-0" />
                    : <Square className="w-5 h-5 text-gray-400 flex-shrink-0" />}
                <ChildRowContent child={child} hasAllergies={hasAllergies} hasMedication={hasMedication} enrollments={enrollments} getCampName={getCampName} />
            </div>
        );
    }

    return (
        <div className="flex items-center gap-4 px-6 py-4 hover:bg-gray-50 transition-colors">
            {/* Avatar */}
            <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                {child.photo_url ? (
                    <img src={child.photo_url} alt="" className="w-10 h-10 rounded-full object-cover" />
                ) : (
                    <span className="text-sm font-bold text-blue-600">
                        {child.first_name?.charAt(0)}{child.last_name?.charAt(0)}
                    </span>
                )}
            </div>

            {/* Name + school */}
            <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 truncate">{child.first_name} {child.last_name}</p>
                <p className="text-sm text-gray-500 truncate">
                    {[child.grade, child.school].filter(Boolean).join(' · ')}
                </p>
            </div>

            {/* Badges */}
            <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
                {hasAllergies && (
                    <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs font-medium">Alergias</span>
                )}
                {hasMedication && (
                    <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs font-medium">Medicación</span>
                )}
                {enrollments.map((e) => (
                    <span key={e.camp_id} className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" />{getCampName(e.camp_id)}
                    </span>
                ))}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1 flex-shrink-0">
                {canEdit && (
                    <Link
                        to={`/children/${child.id}/edit`}
                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Editar"
                    >
                        <Edit className="w-4 h-4" />
                    </Link>
                )}
                <Link
                    to={`/children/${child.id}`}
                    className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                    title="Ver ficha"
                >
                    <ChevronRight className="w-4 h-4" />
                </Link>
            </div>
        </div>
    );
}

function ChildRowContent({ child, hasAllergies, hasMedication, enrollments, getCampName }: {
    child: Child;
    hasAllergies: boolean;
    hasMedication: boolean;
    enrollments: { camp_id: string; status: string }[];
    getCampName: (id: string) => string;
}) {
    return (
        <>
            <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                {child.photo_url ? (
                    <img src={child.photo_url} alt="" className="w-10 h-10 rounded-full object-cover" />
                ) : (
                    <span className="text-sm font-bold text-blue-600">
                        {child.first_name?.charAt(0)}{child.last_name?.charAt(0)}
                    </span>
                )}
            </div>
            <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 truncate">{child.first_name} {child.last_name}</p>
                <p className="text-sm text-gray-500 truncate">
                    {[child.grade, child.school].filter(Boolean).join(' · ')}
                </p>
            </div>
            <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
                {hasAllergies && <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs font-medium">Alergias</span>}
                {hasMedication && <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs font-medium">Medicación</span>}
                {enrollments.map((e) => (
                    <span key={e.camp_id} className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" />{getCampName(e.camp_id)}
                    </span>
                ))}
            </div>
        </>
    );
}
