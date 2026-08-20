import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { getAge } from '../../utils/ageUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Users, AlertCircle, ChevronDown, ChevronUp,
    Pill, UtensilsCrossed, Phone, Coffee,
    Shield, CalendarX,
} from 'lucide-react';
import type { Child, ChildMedicalInfo, Family, Enrollment, EnrollmentService, Week, Service } from '../../types';

interface ChildData {
    child: Child;
    medical?: ChildMedicalInfo;
    family?: Family;
    enrollments: Enrollment[];
}

export function MyChildrenPage() {
    const { t, i18n } = useTranslation();
    const { user } = useAuth();
    const { camps } = useDataStore();
    const [childData, setChildData] = useState<ChildData[]>([]);
    const [enrollmentServices, setEnrollmentServices] = useState<EnrollmentService[]>([]);
    const [weeks, setWeeks] = useState<Week[]>([]);
    const [services, setServices] = useState<Service[]>([]);
    const [loading, setLoading] = useState(true);
    const [expandedChild, setExpandedChild] = useState<string | null>(null);

    const locale = i18n.language === 'ca' ? 'ca-ES' : 'es-ES';
    const DAY_LABELS = t('myChildren.day_abbrevs', { returnObjects: true }) as string[];
    const DAY_NAMES = t('manageServices.days', { returnObjects: true }) as string[];

    useEffect(() => {
        if (!user?.id || !user?.organization_id) return;

        const load = async () => {
            const orFilter = user.email
                ? `user_id.eq.${user.id},email.ilike.${user.email}`
                : `user_id.eq.${user.id}`;
            const { data: familiesData } = await supabase
                .from('families')
                .select('*, children_families(child_id)')
                .or(orFilter);

            if (!familiesData || familiesData.length === 0) { setLoading(false); return; }

            // Map each child to its corresponding family
            const childFamilyMap: Record<string, Family> = {};
            for (const fam of familiesData) {
                for (const cf of (fam.children_families as { child_id: string }[])) {
                    childFamilyMap[cf.child_id] = fam as Family;
                }
            }
            const childIds = Object.keys(childFamilyMap);
            if (childIds.length === 0) { setLoading(false); return; }

            const [childrenRes, medicalRes, enrollmentsRes, servicesRes] = await Promise.all([
                supabase.from('children').select('*').in('id', childIds),
                supabase.from('child_medical_info').select('*').in('child_id', childIds),
                supabase.from('enrollments').select('*').in('child_id', childIds).not('status', 'in', '(cancelled,completed)'),
                supabase.from('services').select('*').eq('organization_id', user.organization_id),
            ]);

            const children = childrenRes.data ?? [];
            const medicalMap: Record<string, ChildMedicalInfo> = {};
            for (const m of (medicalRes.data ?? [])) medicalMap[m.child_id] = m;

            const enrollments = enrollmentsRes.data ?? [];
            const enrollmentsByChild: Record<string, Enrollment[]> = {};
            for (const e of enrollments) {
                if (!enrollmentsByChild[e.child_id]) enrollmentsByChild[e.child_id] = [];
                enrollmentsByChild[e.child_id].push(e);
            }

            setServices(servicesRes.data ?? []);

            const enrollmentIds = enrollments.map(e => e.id);
            const campIds = [...new Set(enrollments.map(e => e.camp_id))];

            if (enrollmentIds.length > 0) {
                const [esRes, weeksRes] = await Promise.all([
                    supabase.from('enrollment_services').select('*').in('enrollment_id', enrollmentIds),
                    supabase.from('weeks').select('*').in('camp_id', campIds),
                ]);
                setEnrollmentServices(esRes.data ?? []);
                setWeeks(weeksRes.data ?? []);
            }

            setChildData(children.map(child => ({
                child,
                medical: medicalMap[child.id],
                family: childFamilyMap[child.id],
                enrollments: enrollmentsByChild[child.id] ?? [],
            })));
            setLoading(false);
        };

        load();
    }, [user?.id]);

    const getCampName = (campId: string) => camps.find(c => c.id === campId)?.name ?? t('myChildren.fallback_center');
    const getWeekLabel = (weekId: string) => {
        const w = weeks.find(w => w.id === weekId);
        if (!w) return t('myChildren.fallback_week');
        return w.name || `Sem. ${w.week_number} (${new Date(w.start_date + 'T00:00:00').toLocaleDateString(locale, { day: '2-digit', month: 'short' })} – ${new Date(w.end_date + 'T00:00:00').toLocaleDateString(locale, { day: '2-digit', month: 'short' })})`;
    };
    const getServiceName = (serviceId: string) => services.find(s => s.id === serviceId)?.name ?? t('myChildren.fallback_service');

    const hasMedicalAlerts = (medical?: ChildMedicalInfo) =>
        (medical?.allergies?.length ?? 0) > 0 ||
        (medical?.medications?.length ?? 0) > 0 ||
        (medical?.dietary_restrictions?.length ?? 0) > 0;

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{t('myChildren.page_title')}</h1>
                    <p className="text-gray-500 text-sm mt-0.5">{childData.length} {childData.length === 1 ? t('myChildren.registered_one') : t('myChildren.registered_many')}</p>
                </div>
            </div>

            {childData.length === 0 ? (
                <div className="card text-center py-12">
                    <Users className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('myChildren.empty_title')}</h3>
                    <p className="text-gray-500">{t('myChildren.empty_desc')}</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {childData.map(({ child, medical, family, enrollments }) => {
                        const isExpanded = expandedChild === child.id;
                        const age = getAge(child.birth_date);
                        const alerts = hasMedicalAlerts(medical);

                        return (
                            <div key={child.id} className="card p-0 overflow-hidden">
                                {/* Header siempre visible */}
                                <div className="p-4">
                                    <div className="flex items-start gap-3">
                                        {/* Info */}
                                        <div className="flex-1 min-w-0">
                                            {/* Nombre + avatar en la misma línea */}
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <div className="w-7 h-7 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                                                    {child.photo_url ? (
                                                        <img src={child.photo_url} alt="" className="w-7 h-7 rounded-full object-cover" />
                                                    ) : (
                                                        <span className="text-xs font-bold text-blue-600">
                                                            {child.first_name.charAt(0)}{child.last_name.charAt(0)}
                                                        </span>
                                                    )}
                                                </div>
                                                <h2 className="font-semibold text-gray-900">{child.first_name} {child.last_name}</h2>
                                                {alerts && (
                                                    <span className="flex items-center gap-1 px-1.5 py-0.5 bg-red-50 text-red-600 rounded text-xs font-medium">
                                                        <Shield className="w-3 h-3" /> {t('myChildren.medical_alert_badge')}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm text-gray-500 mt-0.5 ml-9">
                                                {age} {t('common.years')}{child.school ? ` · ${child.school}` : ''}{child.grade ? ` · ${child.grade}` : ''}
                                            </p>
                                            {/* Inscripciones como chips compactos */}
                                            <div className="flex flex-wrap gap-1.5 mt-1.5 ml-9">
                                                {enrollments.length > 0 ? enrollments.map(e => (
                                                    <span key={e.id} className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                                        e.status === 'confirmed' ? 'bg-green-100 text-green-700' :
                                                        e.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                                                        'bg-amber-100 text-amber-700'
                                                    }`}>
                                                        {getCampName(e.camp_id)}
                                                    </span>
                                                )) : (
                                                    <span className="flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs font-medium">
                                                        <CalendarX className="w-3 h-3" />
                                                        {t('myChildren.no_enrollment_badge')}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                    </div>
                                </div>

                                {/* Toggle expandir */}
                                <button
                                    onClick={() => setExpandedChild(isExpanded ? null : child.id)}
                                    className="w-full flex items-center justify-center gap-1 py-2 text-xs text-gray-400 hover:text-gray-600 hover:bg-gray-50 border-t border-gray-100 transition-colors"
                                >
                                    {isExpanded ? (
                                        <><ChevronUp className="w-3.5 h-3.5" /> {t('myChildren.hide_detail')}</>
                                    ) : (
                                        <><ChevronDown className="w-3.5 h-3.5" /> {t('myChildren.show_detail')}</>
                                    )}
                                </button>

                                {/* Detalle expandido */}
                                {isExpanded && (
                                    <div className="border-t border-gray-100 divide-y divide-gray-50">

                                        {/* Sin inscripciones */}
                                        {enrollments.length === 0 && (
                                            <div className="p-4">
                                                <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                                                    <CalendarX className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                                                    <div>
                                                        <p className="text-sm font-semibold text-amber-800">{t('myChildren.no_enrollment_title')}</p>
                                                        <p className="text-xs text-amber-700 mt-0.5">{t('myChildren.no_enrollment_desc')}</p>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Inscripciones */}
                                        {enrollments.length > 0 && (
                                            <div className="p-4 space-y-3">
                                                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('myChildren.active_enrollments')}</h3>
                                                {enrollments.map(enrollment => {
                                                    const es = enrollmentServices.filter(s => s.enrollment_id === enrollment.id);
                                                    const byWeek = es.reduce<Record<string, EnrollmentService[]>>((acc, s) => {
                                                        if (!acc[s.week_id]) acc[s.week_id] = [];
                                                        acc[s.week_id].push(s);
                                                        return acc;
                                                    }, {});
                                                    const weekIds = Object.keys(byWeek).sort((a, b) => {
                                                        const wa = weeks.find(w => w.id === a)?.week_number ?? 0;
                                                        const wb = weeks.find(w => w.id === b)?.week_number ?? 0;
                                                        return wa - wb;
                                                    });

                                                    return (
                                                        <div key={enrollment.id} className="bg-gray-50 rounded-xl p-3 space-y-2">
                                                            <div className="flex items-center justify-between">
                                                                <p className="font-medium text-gray-900 text-sm">{getCampName(enrollment.camp_id)}</p>
                                                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                                                    enrollment.status === 'confirmed' ? 'bg-green-100 text-green-700' :
                                                                    enrollment.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                                                                    'bg-amber-100 text-amber-700'
                                                                }`}>
                                                                    {enrollment.status === 'confirmed' ? t('myChildren.status_confirmed') :
                                                                     enrollment.status === 'approved' ? t('myChildren.status_approved') : t('myChildren.status_pending')}
                                                                </span>
                                                            </div>
                                                            {weekIds.length > 0 ? weekIds.map(weekId => (
                                                                <div key={weekId} className="bg-white rounded-lg p-2.5 border border-gray-100">
                                                                    <p className="text-xs font-medium text-gray-400 mb-2">{getWeekLabel(weekId)}</p>
                                                                    <div className="space-y-1.5">
                                                                        {byWeek[weekId].map(svc => (
                                                                            <div key={svc.id} className="flex items-center gap-2">
                                                                                <Coffee className="w-3 h-3 text-gray-400 flex-shrink-0" />
                                                                                <span className="text-xs text-gray-700 flex-1">{getServiceName(svc.service_id)}</span>
                                                                                <div className="flex gap-0.5">
                                                                                    {[1,2,3,4,5,6,7].map(d => (
                                                                                        <span key={d}
                                                                                            title={DAY_NAMES[d-1]}
                                                                                            className={`w-4 h-4 rounded text-[9px] font-medium flex items-center justify-center ${
                                                                                                svc.days?.includes(d) ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-300'
                                                                                            }`}
                                                                                        >
                                                                                            {DAY_LABELS[d-1]}
                                                                                        </span>
                                                                                    ))}
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            )) : (
                                                                <p className="text-xs text-gray-400 italic">{t('myChildren.no_services')}</p>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {/* Información médica */}
                                        {medical && hasMedicalAlerts(medical) && (
                                            <div className="p-4 space-y-2">
                                                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1">
                                                    <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                                                    {t('myChildren.medical_title')}
                                                </h3>
                                                <div className="grid grid-cols-1 gap-2">
                                                    {(medical.allergies?.length ?? 0) > 0 && (
                                                        <div className="flex items-start gap-2 p-2.5 bg-red-50 rounded-lg">
                                                            <AlertCircle className="w-3.5 h-3.5 text-red-500 mt-0.5 flex-shrink-0" />
                                                            <div>
                                                                <p className="text-xs font-semibold text-red-700">{t('myChildren.allergies')}</p>
                                                                <p className="text-xs text-gray-800 mt-0.5">{medical.allergies!.join(', ')}</p>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {(medical.medications?.length ?? 0) > 0 && (
                                                        <div className="flex items-start gap-2 p-2.5 bg-amber-50 rounded-lg">
                                                            <Pill className="w-3.5 h-3.5 text-amber-600 mt-0.5 flex-shrink-0" />
                                                            <div>
                                                                <p className="text-xs font-semibold text-amber-700">{t('myChildren.medications')}</p>
                                                                <p className="text-xs text-gray-800 mt-0.5">{medical.medications!.join(', ')}</p>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {(medical.dietary_restrictions?.length ?? 0) > 0 && (
                                                        <div className="flex items-start gap-2 p-2.5 bg-orange-50 rounded-lg">
                                                            <UtensilsCrossed className="w-3.5 h-3.5 text-orange-600 mt-0.5 flex-shrink-0" />
                                                            <div>
                                                                <p className="text-xs font-semibold text-orange-700">{t('myChildren.dietary')}</p>
                                                                <p className="text-xs text-gray-800 mt-0.5">{medical.dietary_restrictions!.join(', ')}</p>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {medical.medical_notes && (
                                                        <div className="p-2.5 bg-blue-50 rounded-lg">
                                                            <p className="text-xs font-semibold text-blue-700">{t('myChildren.medical_notes')}</p>
                                                            <p className="text-xs text-gray-800 mt-0.5">{medical.medical_notes}</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Contacto familiar */}
                                        {family && (
                                            <div className="p-4 space-y-2">
                                                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1">
                                                    <Phone className="w-3.5 h-3.5" />
                                                    {t('myChildren.contact_title')}
                                                </h3>
                                                <div className="grid grid-cols-2 gap-2 text-sm">
                                                    <div className="p-2.5 bg-gray-50 rounded-lg">
                                                        <p className="text-xs text-gray-500">{t('myChildren.main_contact')}</p>
                                                        <p className="font-medium text-gray-900 text-sm">{family.primary_contact_name}</p>
                                                    </div>
                                                    {family.phone1 && (
                                                        <a href={`tel:${family.phone1}`} className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-lg hover:bg-green-50 transition-colors">
                                                            <Phone className="w-4 h-4 text-gray-400" />
                                                            <div>
                                                                <p className="text-xs text-gray-500">{t('myChildren.phone')}</p>
                                                                <p className="font-medium text-gray-900 text-sm">{family.phone1}</p>
                                                            </div>
                                                        </a>
                                                    )}
                                                    {family.emergency_contact_name && (
                                                        <div className="col-span-2 p-2.5 bg-red-50 rounded-lg">
                                                            <p className="text-xs font-medium text-red-700">{t('myChildren.emergency_prefix')} · {family.emergency_contact_name}</p>
                                                            {family.emergency_contact_phone && (
                                                                <a href={`tel:${family.emergency_contact_phone}`} className="text-sm font-semibold text-gray-900 hover:text-red-700">
                                                                    {family.emergency_contact_phone}
                                                                </a>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
