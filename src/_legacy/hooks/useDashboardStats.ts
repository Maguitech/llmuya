import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

export interface CenterStat {
    id: string;
    name: string;
    capacity: number | null;
    enrolled: number;
    peakWeekChildren: number;
    avgWeeklyOccupancy: number;
    groups: number;
    monitors: number;
    ratio: number | null;
}

export interface WeekOccupancy {
    week_id: string;
    week_name: string;
    start_date: string;
    end_date: string;
    camp_id: string;
    camp_name: string;
    contracted: number;
}

export interface ServiceStat {
    service_id: string;
    service_name: string;
    contracted: number;
}

export interface DashboardStats {
    totalChildren: number;
    totalFamilies: number;
    enrolledChildren: number;
    activeAlerts: number;
    criticalAlerts: number;
    pendingIncidents: number;
    siblingsCount: number;
    presentToday: number;
    centerStats: CenterStat[];
    weekOccupancy: WeekOccupancy[];
    peakWeek: WeekOccupancy | null;
    activeWeek: { name: string; start_date: string; end_date: string; camp_name: string } | null;
    nextWeek: { name: string; start_date: string; end_date: string; daysUntil: number } | null;
    serviceStats: ServiceStat[];
    childrenWithoutGroup: number;
    childrenWithAllergies: number;
    childrenWithMedication: number;
    familiesWithoutPortal: number;
    childrenWithoutGroupIds: string[];
    childrenWithAllergiesIds: string[];
    childrenWithMedicationIds: string[];
    walkIns: number;
    walkInIds: string[];
    loading: boolean;
    error: string | null;
}

const EMPTY: DashboardStats = {
    totalChildren: 0, totalFamilies: 0, enrolledChildren: 0,
    activeAlerts: 0, criticalAlerts: 0, pendingIncidents: 0, siblingsCount: 0,
    presentToday: 0,
    centerStats: [], weekOccupancy: [], peakWeek: null,
    activeWeek: null, nextWeek: null,
    serviceStats: [],
    childrenWithoutGroup: 0, childrenWithAllergies: 0,
    childrenWithMedication: 0, familiesWithoutPortal: 0,
    childrenWithoutGroupIds: [], childrenWithAllergiesIds: [], childrenWithMedicationIds: [],
    walkIns: 0, walkInIds: [],
    loading: true, error: null,
};

export function useDashboardStats(): DashboardStats {
    const { user } = useAuth();
    const [stats, setStats] = useState<DashboardStats>(EMPTY);

    useEffect(() => {
        if (!user?.organization_id) return;
        const orgId = user.organization_id;
        const today = new Date().toISOString().split('T')[0];

        async function load() {
            try {
                // Step 1: get season id
                const { data: seasonData } = await supabase
                    .from('seasons')
                    .select('id')
                    .eq('organization_id', orgId)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single();
                const seasonId = seasonData?.id ?? '';

                // Step 2: all parallel queries
                // enrollment_services is fetched separately with pagination to bypass
                // Supabase's server-side row limit (default 1000) — the table grows with data volume.
                const fetchAllEnrollmentServices = async () => {
                    const PAGE = 1000;
                    const rows: { enrollment_id: string; week_id: string; service_id: string }[] = [];
                    let from = 0;
                    while (true) {
                        const { data, error } = await supabase
                            .from('enrollment_services')
                            .select('enrollment_id, week_id, service_id')
                            .range(from, from + PAGE - 1);
                        if (error || !data || data.length === 0) break;
                        rows.push(...data);
                        if (data.length < PAGE) break;
                        from += PAGE;
                    }
                    return rows;
                };

                const [
                    childrenRes,
                    familiesRes,
                    enrollmentsRes,
                    alertsRes,
                    incidentsRes,
                    attendanceRes,
                    campsRes,
                    groupsRes,
                    weeksRes,
                    staffAssignRes,
                    enrollmentServices,
                    servicesRes,
                    medicalRes,
                    siblingsRes,
                    familiesPortalRes,
                ] = await Promise.all([
                    supabase.from('children').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
                    supabase.from('families').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
                    supabase.from('enrollments').select('id, child_id, camp_id, group_id, enrollment_source').eq('organization_id', orgId).neq('status', 'cancelled'),
                    supabase.from('alerts').select('id, priority').eq('organization_id', orgId).in('status', ['active', 'acknowledged']),
                    supabase.from('incidents').select('id').eq('organization_id', orgId).neq('status', 'resolved'),
                    supabase.from('daily_attendance').select('enrollment_id, status').eq('date', today),
                    supabase.from('camps').select('id, name, capacity').eq('season_id', seasonId),
                    supabase.from('groups').select('id, camp_id'),
                    supabase.from('weeks').select('id, name, start_date, end_date, camp_id'),
                    supabase.from('staff_assignments').select('staff_id, week_id, group_id, role'),
                    fetchAllEnrollmentServices(),
                    supabase.from('services').select('id, name').eq('organization_id', orgId),
                    supabase.from('child_medical_info').select('child_id, allergies, medications'),
                    // hermanos: familias con más de 1 hijo vía children_families
                    supabase.from('children_families').select('family_id').then(async (r) => {
                        if (r.error || !r.data) return { data: 0 };
                        const counts: Record<string, number> = {};
                        for (const row of r.data) {
                            counts[row.family_id] = (counts[row.family_id] ?? 0) + 1;
                        }
                        return { data: Object.values(counts).filter(n => n > 1).length };
                    }),
                    supabase.from('families').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).eq('portal_access_enabled', false),
                ]);

                const enrollments = enrollmentsRes.data ?? [];
                const camps = campsRes.data ?? [];
                const groups = groupsRes.data ?? [];
                const weeks = weeksRes.data ?? [];
                const staffAssignments = staffAssignRes.data ?? [];
                const services = servicesRes.data ?? [];
                const medical = medicalRes.data ?? [];
                const alerts = alertsRes.data ?? [];
                const attendance = attendanceRes.data ?? [];

                // ── KPIs ──────────────────────────────────────────
                const totalChildren = childrenRes.count ?? 0;
                const totalFamilies = familiesRes.count ?? 0;
                const enrolledChildren = new Set(enrollments.map(e => e.child_id)).size;
                const activeAlerts = alerts.length;
                const criticalAlerts = alerts.filter(a => ['critical', 'urgent'].includes(a.priority)).length;
                const pendingIncidents = incidentsRes.data?.length ?? 0;
                const siblingsCount = (siblingsRes as { data: number }).data ?? 0;

                // ── Asistencia hoy ────────────────────────────────
                const enrolledIdSet = new Set(enrollments.map(e => e.id));
                const presentToday = attendance.filter(
                    a => enrolledIdSet.has(a.enrollment_id) && ['present', 'late'].includes(a.status)
                ).length;

                // ── Por centro ────────────────────────────────────
                const centerStats: CenterStat[] = camps.map(camp => {
                    const campEnrollments = enrollments.filter(e => e.camp_id === camp.id);
                    const campGroups = groups.filter(g => g.camp_id === camp.id);
                    const campWeekIds = new Set(weeks.filter(w => w.camp_id === camp.id).map(w => w.id));
                    const campGroupIds = new Set(campGroups.map(g => g.id));
                    const campMonitors = new Set(
                        staffAssignments
                            .filter(sa =>
                                sa.role === 'monitor' &&
                                ((sa.week_id && campWeekIds.has(sa.week_id)) ||
                                 (sa.group_id && campGroupIds.has(sa.group_id)))
                            )
                            .map(sa => sa.staff_id)
                    ).size;
                    const enrolled = new Set(campEnrollments.map(e => e.child_id)).size;

                    // Niños reales por semana (distinct enrollment_ids, no filas de servicio)
                    const campWeeks = weeks.filter(w => w.camp_id === camp.id);
                    const weeklyChildCounts = campWeeks
                        .map(w => new Set(enrollmentServices.filter(es => es.week_id === w.id).map(es => es.enrollment_id)).size)
                        .filter(n => n > 0);
                    const peakWeekChildren = weeklyChildCounts.length > 0 ? Math.max(...weeklyChildCounts) : 0;
                    const avgWeeklyOccupancy = weeklyChildCounts.length > 0
                        ? Math.round(weeklyChildCounts.reduce((a, b) => a + b, 0) / weeklyChildCounts.length)
                        : 0;

                    const referenceCount = peakWeekChildren > 0 ? peakWeekChildren : enrolled;
                    return {
                        id: camp.id,
                        name: camp.name,
                        capacity: (camp as { id: string; name: string; capacity?: number }).capacity ?? null,
                        enrolled,
                        peakWeekChildren,
                        avgWeeklyOccupancy,
                        groups: campGroups.length,
                        monitors: campMonitors,
                        ratio: campMonitors > 0 ? Math.round(referenceCount / campMonitors) : null,
                    };
                }).sort((a, b) => b.enrolled - a.enrolled);

                // ── Ocupación por semana ──────────────────────────
                const weekOccupancy: WeekOccupancy[] = weeks
                    .map(w => {
                        const camp = camps.find(c => c.id === w.camp_id);
                        const contracted = new Set(
                            enrollmentServices.filter(es => es.week_id === w.id).map(es => es.enrollment_id)
                        ).size;
                        return {
                            week_id: w.id,
                            week_name: w.name,
                            start_date: w.start_date,
                            end_date: w.end_date,
                            camp_id: w.camp_id,
                            camp_name: camp?.name ?? '',
                            contracted,
                        };
                    })
                    .filter(w => w.contracted > 0)
                    .sort((a, b) => a.start_date.localeCompare(b.start_date));

                const peakWeek = weekOccupancy.length > 0
                    ? weekOccupancy.reduce((max, w) => w.contracted > max.contracted ? w : max, weekOccupancy[0])
                    : null;

                // ── Semana activa / próxima ───────────────────────
                const activeWeekData = weeks.find(w => w.start_date <= today && w.end_date >= today);
                const activeWeek = activeWeekData ? {
                    name: activeWeekData.name,
                    start_date: activeWeekData.start_date,
                    end_date: activeWeekData.end_date,
                    camp_name: camps.find(c => c.id === activeWeekData.camp_id)?.name ?? '',
                } : null;

                const nextWeekData = weeks
                    .filter(w => w.start_date > today)
                    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
                const nextWeek = nextWeekData ? {
                    name: nextWeekData.name,
                    start_date: nextWeekData.start_date,
                    end_date: nextWeekData.end_date,
                    daysUntil: Math.ceil(
                        (new Date(nextWeekData.start_date + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86400000
                    ),
                } : null;

                // ── Distribución servicios ────────────────────────
                // Count unique children (via enrollment_id → child_id) who have each
                // service contracted at least once — not raw enrollment_service rows.
                const enrollmentChildMap = new Map(enrollments.map(e => [e.id, e.child_id]));
                const serviceStats: ServiceStat[] = services.map(s => {
                    const children = new Set(
                        enrollmentServices
                            .filter(es => es.service_id === s.id)
                            .map(es => enrollmentChildMap.get(es.enrollment_id))
                            .filter(Boolean)
                    );
                    return {
                        service_id: s.id,
                        service_name: s.name,
                        contracted: children.size,
                    };
                }).sort((a, b) => b.contracted - a.contracted);

                // ── Insights ──────────────────────────────────────
                const enrolledChildSet = new Set(enrollments.map(e => e.child_id));
                const childrenWithGroupSet = new Set(
                    enrollments.filter(e => e.group_id).map(e => e.child_id)
                );
                const childrenWithoutGroupIds = [...enrolledChildSet].filter(id => !childrenWithGroupSet.has(id));
                const childrenWithoutGroup = childrenWithoutGroupIds.length;

                type MedRow = { child_id: string; allergies: string[] | null; medications: string[] | null };
                const childrenWithAllergiesIds = (medical as MedRow[]).filter(m => m.allergies && m.allergies.length > 0).map(m => m.child_id);
                const childrenWithMedicationIds = (medical as MedRow[]).filter(m => m.medications && m.medications.length > 0).map(m => m.child_id);
                const childrenWithAllergies = childrenWithAllergiesIds.length;
                const childrenWithMedication = childrenWithMedicationIds.length;
                const familiesWithoutPortal = familiesPortalRes.count ?? 0;

                // Walk-ins: enrollments created from the attendance page (no contract yet)
                const walkInIds = [...new Set(
                    (enrollments as { child_id: string; enrollment_source?: string | null }[])
                        .filter(e => e.enrollment_source === 'walk_in')
                        .map(e => e.child_id)
                )];
                const walkIns = walkInIds.length;

                setStats({
                    totalChildren, totalFamilies, enrolledChildren,
                    activeAlerts, criticalAlerts, pendingIncidents, siblingsCount,
                    presentToday,
                    centerStats, weekOccupancy, peakWeek,
                    activeWeek, nextWeek,
                    serviceStats,
                    childrenWithoutGroup, childrenWithAllergies,
                    childrenWithMedication, familiesWithoutPortal,
                    childrenWithoutGroupIds, childrenWithAllergiesIds, childrenWithMedicationIds,
                    walkIns, walkInIds,
                    loading: false, error: null,
                });
            } catch (err) {
                setStats(s => ({ ...s, loading: false, error: String(err) }));
            }
        }

        load();
    }, [user?.organization_id]); // eslint-disable-line react-hooks/exhaustive-deps

    return stats;
}
