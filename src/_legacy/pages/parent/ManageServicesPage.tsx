import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { ArrowLeft, Loader2, Lock, Info } from 'lucide-react';
import type { Service, Week, Enrollment, EnrollmentService } from '../../types';

const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

interface ChildOption {
    id: string;
    first_name: string;
    last_name: string;
    enrollments: Enrollment[];
}

export function ManageServicesPage() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { camps, portalSettings } = useDataStore();

    const DAY_NAMES = t('manageServices.days', { returnObjects: true }) as string[];

    if (!portalSettings.services_enabled) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                    <Lock className="w-8 h-8 text-gray-400" />
                </div>
                <h2 className="text-lg font-semibold text-gray-700 mb-1">{t('manageServices.disabled_title')}</h2>
                <p className="text-sm text-gray-500 mb-4">{t('manageServices.disabled_msg')}</p>
                <button onClick={() => navigate('/')} className="btn-secondary text-sm">{t('manageServices.back_home')}</button>
            </div>
        );
    }

    const [children, setChildren] = useState<ChildOption[]>([]);
    const [selectedChild, setSelectedChild] = useState('');
    const [selectedEnrollment, setSelectedEnrollment] = useState('');
    const [selectedWeek, setSelectedWeek] = useState('');
    const [weeks, setWeeks] = useState<Week[]>([]);
    const [services, setServices] = useState<Service[]>([]);
    const [esMap, setEsMap] = useState<Record<string, EnrollmentService>>({});
    // ES de todas las demás inscripciones del hijo para detectar solapamientos
    // serviceId -> days activos en otros centros (para la semana con mismas fechas)
    const [otherEnrollmentsDays, setOtherEnrollmentsDays] = useState<Record<string, number[]>>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [conflict, setConflict] = useState<string | null>(null);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const isoDay = (d: Date) => {
        const day = d.getDay();
        return day === 0 ? 7 : day;
    };

    // Carga inicial: hijos + todas sus inscripciones activas
    useEffect(() => {
        if (!user?.id || !user?.organization_id) return;
        const load = async () => {
            const orFilter = user.email
                    ? `user_id.eq.${user.id},email.ilike.${user.email}`
                    : `user_id.eq.${user.id}`;
            const { data: familiesData } = await supabase
                .from('families')
                .select('id, children_families(child_id)')
                .or(orFilter);

            if (!familiesData || familiesData.length === 0) { setLoading(false); return; }

            const childIds = familiesData.flatMap(f =>
                (f.children_families as { child_id: string }[]).map(cf => cf.child_id)
            );
            if (childIds.length === 0) { setLoading(false); return; }

            const [kidsRes, enrollRes] = await Promise.all([
                supabase.from('children').select('id, first_name, last_name').in('id', childIds),
                supabase.from('enrollments').select('*').in('child_id', childIds).not('status', 'in', '(cancelled,completed)'),
            ]);

            // Agrupar TODAS las inscripciones por hijo (no solo la última)
            const enrollByChild: Record<string, Enrollment[]> = {};
            for (const e of (enrollRes.data ?? [])) {
                if (!enrollByChild[e.child_id]) enrollByChild[e.child_id] = [];
                enrollByChild[e.child_id].push(e);
            }

            const kids: ChildOption[] = (kidsRes.data ?? [])
                .map(k => ({ ...k, enrollments: enrollByChild[k.id] ?? [] }))
                .filter(k => k.enrollments.length > 0);

            setChildren(kids);
            if (kids.length === 1) {
                setSelectedChild(kids[0].id);
                if (kids[0].enrollments.length === 1) setSelectedEnrollment(kids[0].enrollments[0].id);
            }
            setLoading(false);
        };
        load();
    }, [user?.id]);

    // Al cambiar hijo: auto-seleccionar inscripción si solo tiene una
    useEffect(() => {
        const child = children.find(c => c.id === selectedChild);
        if (!child) return;
        setSelectedEnrollment(child.enrollments.length === 1 ? child.enrollments[0].id : '');
        setWeeks([]);
        setSelectedWeek('');
    }, [selectedChild, children]);

    // Carga semanas y servicios cuando cambia la inscripción seleccionada
    useEffect(() => {
        const child = children.find(c => c.id === selectedChild);
        const enrollment = child?.enrollments.find(e => e.id === selectedEnrollment);
        if (!enrollment) { setWeeks([]); setServices([]); return; }

        supabase.from('weeks').select('*')
            .eq('camp_id', enrollment.camp_id)
            .gte('end_date', today.toISOString().split('T')[0])
            .order('week_number')
            .then(({ data }) => {
                const ws = data ?? [];
                setWeeks(ws);
                const current = ws.find(w => {
                    const start = new Date(w.start_date + 'T00:00:00');
                    const end   = new Date(w.end_date   + 'T00:00:00');
                    return today >= start && today <= end;
                });
                setSelectedWeek(current?.id ?? ws[0]?.id ?? '');
            });

        supabase.from('services').select('*')
            .eq('organization_id', user!.organization_id)
            .eq('is_active', true)
            .eq('is_visible', true)
            .order('sort_order')
            .then(({ data }) => setServices(data ?? []));
    }, [selectedEnrollment, children]);

    // Carga enrollment_services cuando cambia semana o hijo
    const loadES = useCallback(async () => {
        if (!selectedEnrollment || !selectedWeek) return;

        const child = children.find(c => c.id === selectedChild);
        const otherEnrollmentIds = (child?.enrollments ?? [])
            .filter(e => e.id !== selectedEnrollment)
            .map(e => e.id);

        // Obtener rango de fechas de la semana seleccionada para buscar semanas equivalentes
        const currentWeekData = weeks.find(w => w.id === selectedWeek);

        const [currentESRes, otherESRes] = await Promise.all([
            supabase.from('enrollment_services').select('*')
                .eq('enrollment_id', selectedEnrollment)
                .eq('week_id', selectedWeek),
            // Buscar ES de otras inscripciones en semanas con el mismo rango de fechas
            otherEnrollmentIds.length && currentWeekData
                ? supabase.from('enrollment_services').select('*, weeks!inner(start_date, end_date)')
                    .in('enrollment_id', otherEnrollmentIds)
                    .eq('weeks.start_date', currentWeekData.start_date)
                    .eq('weeks.end_date', currentWeekData.end_date)
                : Promise.resolve({ data: [] }),
        ]);

        const map: Record<string, EnrollmentService> = {};
        for (const es of (currentESRes.data ?? [])) map[es.service_id] = es;
        setEsMap(map);

        // Agrupar días de otras inscripciones por servicio
        const otherDays: Record<string, number[]> = {};
        for (const es of ((otherESRes as { data: (EnrollmentService & { weeks?: { start_date: string; end_date: string } })[] }).data ?? [])) {
            if (!otherDays[es.service_id]) otherDays[es.service_id] = [];
            for (const d of (es.days ?? [])) {
                if (!otherDays[es.service_id].includes(d)) otherDays[es.service_id].push(d);
            }
        }
        setOtherEnrollmentsDays(otherDays);
    }, [selectedEnrollment, selectedWeek, selectedChild, children, weeks]);

    useEffect(() => { loadES(); }, [loadES]);

    const getWeekDays = (week: Week): { date: Date; dayNum: number; isPast: boolean }[] => {
        const days = [];
        const start = new Date(week.start_date + 'T00:00:00');
        const end   = new Date(week.end_date   + 'T00:00:00');
        const cur = new Date(start);
        while (cur <= end) {
            days.push({
                date: new Date(cur),
                dayNum: isoDay(cur),
                isPast: cur < today,
            });
            cur.setDate(cur.getDate() + 1);
        }
        return days;
    };

    const handleToggle = async (service: Service, dayNum: number, isPast: boolean) => {
        if (isPast) return;
        if (!selectedEnrollment) return;

        const currentDays: number[] = esMap[service.id]?.days ?? [];
        const isActive = currentDays.includes(dayNum);

        // Bloquear si intenta AÑADIR y ese servicio ya está en otro centro ese día
        if (!isActive && otherEnrollmentsDays[service.id]?.includes(dayNum)) {
            const otherCampName = (() => {
                const child = children.find(c => c.id === selectedChild);
                const otherEnroll = child?.enrollments.find(e => e.id !== selectedEnrollment);
                return otherEnroll ? (camps.find(c => c.id === otherEnroll.camp_id)?.name ?? 'otro centro') : 'otro centro';
            })();
            setConflict(`Ya tienes ${service.name} ese día en ${otherCampName}. Desactívalo primero allí.`);
            return;
        }
        setConflict(null);

        const enrollmentId = selectedEnrollment;
        const existing = esMap[service.id];
        const hasDay = currentDays.includes(dayNum);

        // Calcular nuevos días: proteger días pasados
        let newDays: number[];
        if (hasDay) {
            newDays = currentDays.filter(d => d !== dayNum);
        } else {
            newDays = [...currentDays, dayNum].sort((a, b) => a - b);
        }

        setSaving(`${service.id}-${dayNum}`);
        try {
            if (existing) {
                await supabase
                    .from('enrollment_services')
                    .update({ days: newDays })
                    .eq('id', existing.id);
            } else {
                await supabase
                    .from('enrollment_services')
                    .insert({
                        enrollment_id: enrollmentId,
                        service_id: service.id,
                        week_id: selectedWeek,
                        days: newDays,
                    });
            }
            await loadES();
        } finally {
            setSaving(null);
        }
    };

    const currentWeek = weeks.find(w => w.id === selectedWeek);
    const weekDays = currentWeek ? getWeekDays(currentWeek) : [];
    const child = children.find(c => c.id === selectedChild);
    const enrollment = child?.enrollments.find(e => e.id === selectedEnrollment);
    const campName = enrollment ? camps.find(c => c.id === enrollment.camp_id)?.name : '';

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (children.length === 0) {
        return (
            <div className="max-w-lg mx-auto animate-fadeIn">
                <div className="flex items-center gap-3 mb-6">
                    <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500">
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h1 className="text-xl font-bold text-gray-900">{t('manageServices.page_title')}</h1>
                </div>
                <div className="card text-center py-12">
                    <p className="text-gray-500">{t('manageServices.no_enrollments')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto space-y-4 animate-fadeIn">
            {/* Header */}
            <div className="flex items-center gap-3">
                <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500">
                    <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                    <h1 className="text-xl font-bold text-gray-900">{t('manageServices.page_title')}</h1>
                    <p className="text-sm text-gray-500">{t('manageServices.page_subtitle')}</p>
                </div>
            </div>

            {/* Aviso */}
            <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
                <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <p><Lock className="inline w-3 h-3 mr-1" />{t('manageServices.past_days_note')}</p>
            </div>

            {/* Selector hijo */}
            {children.length > 1 && (
                <div className="card py-3">
                    <label className="label mb-1.5">{t('manageServices.child_label')}</label>
                    <div className="flex gap-2 flex-wrap">
                        {children.map(c => (
                            <button
                                key={c.id}
                                onClick={() => setSelectedChild(c.id)}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                                    selectedChild === c.id
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                }`}
                            >
                                <span className="w-5 h-5 rounded-full bg-white/30 flex items-center justify-center text-xs font-bold">
                                    {c.first_name.charAt(0)}
                                </span>
                                {c.first_name} {c.last_name}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Selector centro (si tiene más de 1 inscripción) */}
            {child && child.enrollments.length > 1 && (
                <div className="card py-3">
                    <label className="label mb-1.5">{t('manageServices.center_label')}</label>
                    <div className="flex gap-2 flex-wrap">
                        {child.enrollments.map(e => {
                            const name = camps.find(c => c.id === e.camp_id)?.name ?? t('parentDashboard.unknown_center');
                            return (
                                <button
                                    key={e.id}
                                    onClick={() => setSelectedEnrollment(e.id)}
                                    className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                                        selectedEnrollment === e.id
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                    }`}
                                >
                                    {name}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Selector semana */}
            {weeks.length > 0 && (
                <div className="card py-3">
                    <div className="flex items-center justify-between mb-2">
                        <label className="label mb-0">{t('manageServices.week_label')}{campName ? ` · ${campName}` : ''}</label>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                        {weeks.map(w => {
                            const start = new Date(w.start_date + 'T00:00:00');
                            const end   = new Date(w.end_date   + 'T00:00:00');
                            const isCurrent = today >= start && today <= end;
                            return (
                                <button
                                    key={w.id}
                                    onClick={() => setSelectedWeek(w.id)}
                                    className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                                        selectedWeek === w.id
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                    }`}
                                >
                                    {w.name || `Sem. ${w.week_number}`}
                                    {isCurrent && <span className="ml-1.5 text-xs opacity-75">(actual)</span>}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Aviso de conflicto */}
            {conflict && (
                <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                    <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    {conflict}
                </div>
            )}

            {/* Grid de servicios */}
            {selectedWeek && services.length > 0 && weekDays.length > 0 && (
                <div className="card p-0 overflow-hidden">
                    {/* Cabecera días */}
                    <div className="grid border-b border-gray-100 bg-gray-50"
                         style={{ gridTemplateColumns: `1fr repeat(${weekDays.length}, 2.5rem)` }}>
                        <div className="px-4 py-2 text-xs font-medium text-gray-500">{t('manageServices.service_label')}</div>
                        {weekDays.map(({ date, dayNum, isPast }) => (
                            <div key={dayNum} className={`flex flex-col items-center py-2 ${isPast ? 'opacity-40' : ''}`}>
                                <span className="text-xs font-medium text-gray-500">{DAY_LABELS[dayNum - 1]}</span>
                                <span className="text-xs text-gray-400">
                                    {date.toLocaleDateString('es-ES', { day: 'numeric' })}
                                </span>
                                {isPast && <Lock className="w-2.5 h-2.5 text-gray-400 mt-0.5" />}
                            </div>
                        ))}
                    </div>

                    {/* Filas servicios */}
                    <div className="divide-y divide-gray-50">
                        {services.map(service => {
                            const es = esMap[service.id];
                            const activeDays: number[] = es?.days ?? [];

                            return (
                                <div key={service.id}
                                     className="grid items-center"
                                     style={{ gridTemplateColumns: `1fr repeat(${weekDays.length}, 2.5rem)` }}>
                                    <div className="px-4 py-3">
                                        <p className="text-sm font-medium text-gray-900">{service.name}</p>
                                        {service.description && (
                                            <p className="text-xs text-gray-400">{service.description}</p>
                                        )}
                                    </div>
                                    {weekDays.map(({ dayNum, isPast }) => {
                                        const isActive = activeDays.includes(dayNum);
                                        const isSavingThis = saving === `${service.id}-${dayNum}`;
                                        const isConflict = !isActive && !isPast && (otherEnrollmentsDays[service.id] ?? []).includes(dayNum);

                                        return (
                                            <div key={dayNum} className="flex items-center justify-center py-3">
                                                {isSavingThis ? (
                                                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                                                ) : isPast ? (
                                                    <div className={`w-6 h-6 rounded-md flex items-center justify-center ${
                                                        isActive ? 'bg-gray-300' : 'bg-gray-100'
                                                    }`}>
                                                        {isActive && <span className="text-white text-xs font-bold">✓</span>}
                                                    </div>
                                                ) : isConflict ? (
                                                    <button
                                                        onClick={() => handleToggle(service, dayNum, isPast)}
                                                        className="w-6 h-6 rounded-md flex items-center justify-center bg-orange-100 border border-orange-300 cursor-not-allowed"
                                                        title={`Ya tienes ${service.name} ese día en otro centro`}
                                                    >
                                                        <span className="text-orange-500 text-xs font-bold">!</span>
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={() => handleToggle(service, dayNum, isPast)}
                                                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                                                            isActive
                                                                ? 'bg-blue-600 hover:bg-blue-700'
                                                                : 'bg-gray-100 hover:bg-gray-200 border border-gray-200'
                                                        }`}
                                                        title={`${isActive ? t('manageServices.remove') : t('manageServices.add')} ${service.name} - ${DAY_NAMES[dayNum - 1]}`}
                                                    >
                                                        {isActive && <span className="text-white text-xs font-bold">✓</span>}
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {selectedChild && weeks.length === 0 && (
                <div className="card text-center py-8 text-gray-400 text-sm">
                    {t('manageServices.no_active_weeks')}
                </div>
            )}
        </div>
    );
}
