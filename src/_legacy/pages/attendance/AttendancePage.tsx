import { useState, useEffect, useCallback } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import { AbsenceModal } from '../../components/attendance/AbsenceModal';
import { EarlyPickupModal } from '../../components/attendance/EarlyPickupModal';
import { AddWalkInModal } from '../../components/attendance/AddWalkInModal';
import {
    UserCheck,
    UserX,
    Clock,
    XCircle,
    Calendar,
    LogIn,
    LogOut,
    AlertTriangle,
    PlusCircle,
    UserPlus,
    UserMinus,
    CheckCheck,
    Building2,
    Info,
    ShieldAlert,
} from 'lucide-react';
import type { AttendanceStatus, DailyAttendance } from '../../types';

// Returns ISO day 1=Mon ... 7=Sun from a YYYY-MM-DD string
function getISODayOfWeek(dateStr: string): number {
    const d = new Date(dateStr + 'T12:00:00');
    const day = d.getDay(); // 0=Sun
    return day === 0 ? 7 : day;
}

const STATUS_STYLES: Record<AttendanceStatus, string> = {
    present:          'bg-green-100 text-green-700',
    late:             'bg-amber-100 text-amber-700',
    absent:           'bg-red-100 text-red-700',
    excused:          'bg-blue-100 text-blue-700',
    notified_absent:  'bg-purple-100 text-purple-700',
    early_pickup:     'bg-orange-100 text-orange-700',
    pending:          'bg-gray-100 text-gray-600',
};

const STATUS_LABELS: Record<AttendanceStatus, string> = {
    present:         'Presente',
    late:            'Tarde',
    absent:          'Ausente',
    excused:         'Justificado',
    notified_absent: 'Ausencia avisada',
    early_pickup:    'Recogida anticipada',
    pending:         'Pendiente',
};

export function AttendancePage() {
    const scope = useAttendanceScope();
    const {
        children, enrollments, camps, weeks,
        attendance, updateAttendance, addAttendance, setAttendance,
        services, groups, absenceNotifications,
    } = useDataStore();

    const today = new Date().toISOString().split('T')[0];
    const [selectedDate, setSelectedDate] = useState(today);
    const [selectedCampId, setSelectedCampId] = useState<string>('');
    const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
    const [selectedServiceId, setSelectedServiceId] = useState<string>(() => {
        const fullDay = services.find(s => s.name.toLowerCase().includes('completa'));
        return fullDay?.id ?? services[0]?.id ?? '';
    });
    const [showAbsenceModal, setShowAbsenceModal] = useState<string | null>(null);
    const [earlyPickup, setEarlyPickup] = useState<{ childId: string; record: DailyAttendance } | null>(null);
    const [isMarkingAll, setIsMarkingAll] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [showFilters, setShowFilters] = useState(false);
    const [showAddWalkIn, setShowAddWalkIn] = useState(false);

    // Contracted enrollment IDs for selected service + date + camp
    const [contractedIds, setContractedIds] = useState<Set<string>>(new Set());
    const [contractDataLoaded, setContractDataLoaded] = useState(false);

    // Auto-dismiss feedback
    useEffect(() => {
        if (!feedback) return;
        const t = setTimeout(() => setFeedback(null), 4000);
        return () => clearTimeout(t);
    }, [feedback]);

    // Set initial camp based on scope
    useEffect(() => {
        if (scope.autoSelectedCampId) {
            setSelectedCampId(scope.autoSelectedCampId);
        } else if (scope.campIds.length > 0 && !selectedCampId) {
            setSelectedCampId(scope.campIds[0]);
        }
    }, [scope.autoSelectedCampId, scope.campIds]); // eslint-disable-line react-hooks/exhaustive-deps

    // Sync service default — prefer "Jornada completa", fall back to first
    useEffect(() => {
        if (!selectedServiceId && services.length > 0) {
            const fullDay = services.find(s => s.name.toLowerCase().includes('completa'));
            setSelectedServiceId(fullDay?.id ?? services[0].id);
        }
    }, [services]); // eslint-disable-line react-hooks/exhaustive-deps

    // Re-fetch attendance when date or service changes.
    // (Re-fetching on service change surfaces rows auto-created by the cascade
    //  trigger for other services when a child is marked present.)
    useEffect(() => {
        supabase.from('daily_attendance').select('*').eq('date', selectedDate).then(({ data }) => {
            if (data) {
                const current = useDataStore.getState().attendance;
                setAttendance([...current.filter(a => a.date !== selectedDate), ...data]);
            }
        });
    }, [selectedDate, selectedServiceId]); // eslint-disable-line react-hooks/exhaustive-deps

    // Fetch contracted enrollment_services for selected service + camp + date
    useEffect(() => {
        if (!selectedServiceId || !selectedCampId) {
            setContractedIds(new Set());
            setContractDataLoaded(false);
            return;
        }
        const activeWeek = weeks.find(w =>
            w.camp_id === selectedCampId &&
            w.start_date <= selectedDate &&
            w.end_date >= selectedDate
        );
        if (!activeWeek) {
            setContractedIds(new Set());
            setContractDataLoaded(true); // loaded but empty — no active week
            return;
        }
        const dow = getISODayOfWeek(selectedDate);
        setContractDataLoaded(false);
        supabase
            .from('enrollment_services')
            .select('enrollment_id')
            .eq('service_id', selectedServiceId)
            .eq('week_id', activeWeek.id)
            .contains('days', [dow])
            .then(({ data }) => {
                setContractedIds(new Set((data ?? []).map((r: { enrollment_id: string }) => r.enrollment_id)));
                setContractDataLoaded(true);
            });
    }, [selectedServiceId, selectedCampId, selectedDate, weeks]); // eslint-disable-line react-hooks/exhaustive-deps

    // Groups visible in the camp selector (respects scope)
    const campGroups = groups.filter(g =>
        g.camp_id === selectedCampId &&
        (scope.visibleGroupIds === null || scope.visibleGroupIds.includes(g.id))
    );

    const todayAttendance = attendance.filter(a =>
        a.date === selectedDate &&
        (!selectedServiceId || a.service_id === selectedServiceId)
    );

    // Enrollment IDs that already have an attendance record today (may include non-contracted)
    const attendedEnrollmentIds = new Set(todayAttendance.map(a => a.enrollment_id));

    // Children visible based on scope + active filters
    const visibleChildren = children.filter(child => {
        const childEnrollments = enrollments.filter(e =>
            e.child_id === child.id &&
            e.status !== 'cancelled' &&
            (selectedCampId ? e.camp_id === selectedCampId : scope.campIds.includes(e.camp_id)) &&
            (scope.visibleGroupIds === null || (e.group_id && scope.visibleGroupIds.includes(e.group_id))) &&
            (selectedGroupId === 'all' || e.group_id === selectedGroupId)
        );
        if (childEnrollments.length === 0) return false;

        // Wait until contract data is resolved before showing any children
        if (!contractDataLoaded) return false;

        // Show only children contracted for this day/service, plus any who already have an attendance record
        return childEnrollments.some(e => contractedIds.has(e.id) || attendedEnrollmentIds.has(e.id));
    });

    const childrenWithAttendance = visibleChildren.map(child => {
        const enrollment = enrollments.find(e =>
            e.child_id === child.id &&
            e.status !== 'cancelled' &&
            (selectedCampId ? e.camp_id === selectedCampId : true) &&
            (selectedGroupId === 'all' || e.group_id === selectedGroupId)
        );
        const childAttendance = todayAttendance.find(a => a.enrollment_id === enrollment?.id);
        const activeAbsence = absenceNotifications.find(n =>
            n.child_id === child.id && n.is_active &&
            n.start_date <= selectedDate && n.end_date >= selectedDate
        );
        let status: AttendanceStatus = childAttendance?.status || 'pending';
        if (!childAttendance && activeAbsence) status = 'notified_absent';
        const isContracted = !contractDataLoaded || contractedIds.size === 0 || contractedIds.has(enrollment?.id ?? '');

        return { ...child, enrollment, attendance: childAttendance, status, activeAbsence, isContracted };
    }).filter(c => c.enrollment);

    const presentCount = childrenWithAttendance.filter(c => ['present', 'late'].includes(c.status)).length;
    const absentCount  = childrenWithAttendance.filter(c => ['absent', 'excused', 'notified_absent'].includes(c.status)).length;
    const pendingCount = childrenWithAttendance.filter(c => c.status === 'pending').length;

    const handleStatusChange = useCallback(async (childId: string, newStatus: AttendanceStatus) => {
        const child = childrenWithAttendance.find(c => c.id === childId);
        if (!child?.enrollment || !selectedServiceId) return;

        const now = new Date().toISOString();
        const patch: Partial<DailyAttendance> = {
            status: newStatus,
            check_in_at: (newStatus === 'present' || newStatus === 'late') ? now : undefined,
        };

        if (child.attendance) {
            const { error } = await supabase.from('daily_attendance').update(patch).eq('id', child.attendance.id);
            if (error) {
                setFeedback({ type: 'error', message: `Error al actualizar asistencia: ${error.message}` });
            } else {
                updateAttendance(child.attendance.id, patch);
            }
        } else {
            const record = {
                enrollment_id: child.enrollment.id,
                date: selectedDate,
                service_id: selectedServiceId,
                non_contracted: !child.isContracted,
                ...patch,
            };
            const { data, error } = await supabase.from('daily_attendance').insert(record).select().single();
            if (error) {
                setFeedback({ type: 'error', message: `Error al registrar asistencia: ${error.message}` });
            } else if (data) {
                addAttendance(data);
            }
        }
    }, [childrenWithAttendance, selectedServiceId, selectedDate, updateAttendance, addAttendance]);

    const handleCheckOut = useCallback(async (childId: string) => {
        const child = childrenWithAttendance.find(c => c.id === childId);
        if (!child?.attendance) return;
        const patch = { check_out_at: new Date().toISOString() };
        const { error } = await supabase.from('daily_attendance').update(patch).eq('id', child.attendance.id);
        if (!error) updateAttendance(child.attendance.id, patch);
    }, [childrenWithAttendance, updateAttendance]);

    const handleMarkAllPresent = async () => {
        const pending = childrenWithAttendance.filter(c => c.status === 'pending' && c.enrollment);
        if (pending.length === 0 || !selectedServiceId) return;

        setIsMarkingAll(true);
        const now = new Date().toISOString();

        const toInsert = pending
            .filter(c => !c.attendance)
            .map(c => ({ enrollment_id: c.enrollment!.id, date: selectedDate, service_id: selectedServiceId, status: 'present' as const, check_in_at: now }));

        const toUpdate = pending
            .filter(c => c.attendance)
            .map(c => c.attendance!.id);

        try {
            if (toInsert.length > 0) {
                const { data } = await supabase.from('daily_attendance').insert(toInsert).select();
                if (data) data.forEach(r => addAttendance(r));
            }
            for (const id of toUpdate) {
                await supabase.from('daily_attendance').update({ status: 'present', check_in_at: now }).eq('id', id);
                updateAttendance(id, { status: 'present', check_in_at: now });
            }
            setFeedback({ type: 'success', message: `${pending.length} niño${pending.length !== 1 ? 's' : ''} marcado${pending.length !== 1 ? 's' : ''} como presentes.` });
        } catch {
            setFeedback({ type: 'error', message: 'Error al marcar presentes. Inténtalo de nuevo.' });
        } finally {
            setIsMarkingAll(false);
        }
    };

    // ── "Sin asignación" state ────────────────────────────────────────────────
    if (scope.mode === 'none') {
        return (
            <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center">
                    <Building2 className="w-8 h-8 text-gray-400" />
                </div>
                <h2 className="text-xl font-semibold text-gray-800">Sin asignación para esta semana</h2>
                <p className="text-gray-500 max-w-sm">
                    No tienes ningún centro o grupo asignado en la semana actual. Contacta con el administrador.
                </p>
            </div>
        );
    }

    const isAdmin = scope.mode === 'admin';
    const selectedCamp = camps.find(c => c.id === selectedCampId);
    const hasExtraFilters = isAdmin || scope.campIds.length > 1 || ((isAdmin || scope.mode === 'lead') && selectedCampId);

    return (
        <div className="space-y-4 animate-fadeIn">
            {/* Header */}
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Asistencia</h1>
                    {!isAdmin && scope.contextLabel && (
                        <p className="text-sm text-indigo-600 font-medium flex items-center gap-1 mt-0.5">
                            <Info className="w-3.5 h-3.5 flex-shrink-0" />
                            {scope.contextLabel}
                        </p>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {pendingCount > 0 && (
                        <button
                            onClick={handleMarkAllPresent}
                            disabled={isMarkingAll || !selectedServiceId}
                            className="btn-primary inline-flex items-center gap-2 text-sm py-2"
                        >
                            <CheckCheck className="w-4 h-4" />
                            <span className="hidden sm:inline">Todos presentes</span>
                            <span className="sm:hidden">Todos</span>
                            ({pendingCount})
                        </button>
                    )}
                    {selectedCampId && selectedServiceId && (
                        <button
                            onClick={() => setShowAddWalkIn(true)}
                            className="btn-secondary inline-flex items-center gap-2 text-sm py-2"
                        >
                            <UserPlus className="w-4 h-4" />
                            <span className="hidden sm:inline">Añadir niño</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Feedback banner */}
            {feedback && (
                <div className={`flex items-center gap-3 p-3 rounded-xl border text-sm font-medium ${
                    feedback.type === 'success'
                        ? 'bg-green-50 border-green-200 text-green-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                }`}>
                    {feedback.type === 'success'
                        ? <UserCheck className="w-4 h-4 flex-shrink-0" />
                        : <AlertTriangle className="w-4 h-4 flex-shrink-0" />}
                    {feedback.message}
                </div>
            )}

            {/* Stats */}
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
                <div className="card !p-3 sm:!p-5 bg-green-50 border-green-200">
                    <div className="flex items-center gap-2 sm:gap-3">
                        <UserCheck className="w-6 h-6 sm:w-8 sm:h-8 text-green-600 flex-shrink-0" />
                        <div>
                            <p className="text-xl sm:text-2xl font-bold text-green-700">{presentCount}</p>
                            <p className="text-xs sm:text-sm text-green-600">Presentes</p>
                        </div>
                    </div>
                </div>
                <div className="card !p-3 sm:!p-5 bg-red-50 border-red-200">
                    <div className="flex items-center gap-2 sm:gap-3">
                        <UserX className="w-6 h-6 sm:w-8 sm:h-8 text-red-600 flex-shrink-0" />
                        <div>
                            <p className="text-xl sm:text-2xl font-bold text-red-700">{absentCount}</p>
                            <p className="text-xs sm:text-sm text-red-600">Ausentes</p>
                        </div>
                    </div>
                </div>
                <div className="card !p-3 sm:!p-5 bg-gray-50 border-gray-200">
                    <div className="flex items-center gap-2 sm:gap-3">
                        <Clock className="w-6 h-6 sm:w-8 sm:h-8 text-gray-600 flex-shrink-0" />
                        <div>
                            <p className="text-xl sm:text-2xl font-bold text-gray-700">{pendingCount}</p>
                            <p className="text-xs sm:text-sm text-gray-600">Pendientes</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="card !p-3 sm:!p-5 space-y-2">
                {/* Always visible: date + service (+ mobile toggle) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={e => setSelectedDate(e.target.value)}
                            className="input !py-2 flex-1 min-w-0"
                        />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                        <select
                            value={selectedServiceId}
                            onChange={e => setSelectedServiceId(e.target.value)}
                            className="input !py-2 flex-1 min-w-0"
                            disabled={services.length === 0}
                        >
                            <option value="" disabled>Servicio</option>
                            {services.map(s => (
                                <option key={s.id} value={s.id}>
                                    {s.name}{s.time_start && s.time_end ? ` (${s.time_start.slice(0,5)}–${s.time_end.slice(0,5)})` : ''}
                                </option>
                            ))}
                        </select>
                        {hasExtraFilters && (
                            <button
                                onClick={() => setShowFilters(v => !v)}
                                className={`sm:hidden p-2.5 rounded-lg border text-sm font-medium flex-shrink-0 ${showFilters ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'border-gray-200 text-gray-500'}`}
                                title="Centro y grupo"
                            >
                                <Building2 className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Extra filters: always on desktop, toggled on mobile */}
                {hasExtraFilters && (
                    <div className={`grid-cols-1 sm:grid-cols-2 gap-2 ${showFilters ? 'grid' : 'hidden sm:grid'}`}>
                        {(isAdmin || scope.campIds.length > 1) && (
                            <select
                                value={selectedCampId}
                                onChange={e => { setSelectedCampId(e.target.value); setSelectedGroupId('all'); }}
                                className="input !py-2 w-full min-w-0"
                            >
                                <option value="">Todos los centros</option>
                                {camps
                                    .filter(c => scope.campIds.includes(c.id))
                                    .map(c => <option key={c.id} value={c.id}>{c.name}</option>)
                                }
                            </select>
                        )}
                        {(isAdmin || scope.mode === 'lead') && selectedCampId && (
                            <select
                                value={selectedGroupId}
                                onChange={e => setSelectedGroupId(e.target.value)}
                                className="input !py-2 w-full min-w-0"
                            >
                                <option value="all">Todos los grupos{selectedCamp ? ` · ${selectedCamp.name}` : ''}</option>
                                {campGroups.map(g => (
                                    <option key={g.id} value={g.id}>
                                        {g.name}{g.age_min != null && g.age_max != null ? ` (${g.age_min}–${g.age_max}a)` : ''}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>
                )}
            </div>

            {/* Attendance list */}
            {childrenWithAttendance.length === 0 ? (
                <div className="card text-center py-12">
                    <UserCheck className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                        {!selectedCampId
                            ? 'Selecciona un centro'
                            : !contractDataLoaded
                            ? 'Cargando...'
                            : contractedIds.size === 0
                            ? 'Sin actividad este día'
                            : 'Sin niños para estos filtros'}
                    </h3>
                    <p className="text-gray-500">
                        {!selectedCampId && isAdmin
                            ? 'Elige un centro en los filtros para ver la asistencia.'
                            : !contractDataLoaded
                            ? 'Obteniendo datos de inscripción...'
                            : contractedIds.size === 0
                            ? 'No hay ninguna semana activa o ningún niño tiene este servicio contratado para esta fecha.'
                            : 'Comprueba los filtros de grupo o servicio.'}
                    </p>
                </div>
            ) : (
                <div className="card divide-y divide-gray-100 p-0 overflow-hidden">
                    {childrenWithAttendance.map(child => {
                        const checkedOut = !!child.attendance?.check_out_at;
                        const isPresent = ['present', 'late'].includes(child.status);

                        return (
                            <div key={child.id} className="px-4 py-3 hover:bg-gray-50 transition-colors">

                                {/* ── Row 1: avatar + name + status ── */}
                                <div className="flex items-center gap-3">
                                    <div className="relative flex-shrink-0">
                                        <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                                            <span className="text-sm font-bold text-blue-600">
                                                {child.first_name?.charAt(0)}{child.last_name?.charAt(0)}
                                            </span>
                                        </div>
                                        {child.activeAbsence && (
                                            <div className="absolute -top-1 -right-1 bg-purple-100 rounded-full p-0.5">
                                                <AlertTriangle className="w-3 h-3 text-purple-600" />
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <p className="font-semibold text-gray-900 truncate">
                                                {child.first_name} {child.last_name}
                                            </p>
                                            {!child.isContracted && (
                                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-700 flex-shrink-0">
                                                    <ShieldAlert className="w-3 h-3" />
                                                    Sin contrato
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5 text-xs text-gray-400 flex-wrap mt-0.5">
                                            {child.grade && <span>{child.grade}</span>}
                                            {child.activeAbsence && (
                                                <span className="text-purple-600">· {child.activeAbsence.reason || 'Ausencia notificada'}</span>
                                            )}
                                            {child.attendance?.check_in_at && (
                                                <span className="font-mono">· ↑{new Date(child.attendance.check_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                            )}
                                            {child.attendance?.check_out_at && (
                                                <span className="font-mono">↓{new Date(child.attendance.check_out_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Status pill — always visible */}
                                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium flex-shrink-0 ${STATUS_STYLES[child.status]}`}>
                                        {STATUS_LABELS[child.status]}
                                    </span>
                                </div>

                                {/* ── Row 2: action buttons (mobile: full width; desktop: inline) ── */}
                                {!checkedOut && (
                                    <div className="mt-3 flex gap-2">
                                        {/* Primary state buttons */}
                                        <button
                                            onClick={() => handleStatusChange(child.id, 'present')}
                                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                                                child.status === 'present'
                                                    ? 'bg-green-500 text-white'
                                                    : 'bg-green-50 text-green-700 hover:bg-green-100'
                                            }`}
                                        >
                                            <LogIn className="w-4 h-4" />
                                            Presente
                                        </button>
                                        <button
                                            onClick={() => handleStatusChange(child.id, 'absent')}
                                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                                                ['absent', 'notified_absent'].includes(child.status)
                                                    ? 'bg-red-500 text-white'
                                                    : 'bg-red-50 text-red-700 hover:bg-red-100'
                                            }`}
                                        >
                                            <XCircle className="w-4 h-4" />
                                            Ausente
                                        </button>

                                        {/* Secondary: checkout + early pickup — only when present */}
                                        {isPresent && (
                                            <button
                                                onClick={() => handleCheckOut(child.id)}
                                                className="px-3 py-2 rounded-xl bg-orange-50 text-orange-600 hover:bg-orange-100 transition-colors flex-shrink-0"
                                                title="Registrar salida"
                                            >
                                                <LogOut className="w-4 h-4" />
                                            </button>
                                        )}
                                        {isPresent && (isAdmin || scope.mode === 'lead') && child.attendance && (
                                            <button
                                                onClick={() => setEarlyPickup({ childId: child.id, record: child.attendance! })}
                                                className="px-3 py-2 rounded-xl bg-orange-50 text-orange-600 hover:bg-orange-100 transition-colors flex-shrink-0"
                                                title="Recogida anticipada"
                                            >
                                                <UserMinus className="w-4 h-4" />
                                            </button>
                                        )}

                                        {/* Notify absence */}
                                        <button
                                            onClick={() => setShowAbsenceModal(child.id)}
                                            className="px-3 py-2 rounded-xl text-gray-300 hover:text-blue-500 hover:bg-blue-50 transition-colors flex-shrink-0"
                                            title="Notificar ausencia futura"
                                        >
                                            <PlusCircle className="w-4 h-4" />
                                        </button>
                                    </div>
                                )}

                                {/* Checked out — only absence button */}
                                {checkedOut && (
                                    <div className="mt-2 flex justify-end">
                                        <button
                                            onClick={() => setShowAbsenceModal(child.id)}
                                            className="p-2 text-gray-300 hover:text-blue-500 transition-colors"
                                            title="Notificar ausencia futura"
                                        >
                                            <PlusCircle className="w-4 h-4" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Absence modal */}
            {showAbsenceModal && (
                <AbsenceModal
                    child={children.find(c => c.id === showAbsenceModal)!}
                    onClose={() => setShowAbsenceModal(null)}
                />
            )}

            {/* Add walk-in modal */}
            {showAddWalkIn && selectedCampId && selectedServiceId && (
                <AddWalkInModal
                    campId={selectedCampId}
                    serviceId={selectedServiceId}
                    date={selectedDate}
                    campName={selectedCamp?.name ?? ''}
                    existingChildIds={childrenWithAttendance.map(c => c.id)}
                    onClose={() => setShowAddWalkIn(false)}
                />
            )}

            {/* Early pickup modal */}
            {earlyPickup && (() => {
                const child = children.find(c => c.id === earlyPickup.childId);
                return child ? (
                    <EarlyPickupModal
                        child={child}
                        attendanceRecord={earlyPickup.record}
                        onClose={() => setEarlyPickup(null)}
                    />
                ) : null;
            })()}
        </div>
    );
}
