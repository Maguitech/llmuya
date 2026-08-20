import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
    Child,
    ChildMedicalInfo,
    Family,
    ChildFamily,
    Staff,
    StaffAvailability,
    StaffAssignment,
    Enrollment,
    EnrollmentCharge,
    DailyAttendance,
    Incident,
    Alert,
    Communication,
    AbsenceNotification,
    Course,
    BillingPeriod,
    Activity,
    ActivityGroup,
    Center,
    Invoice,
    SpecialDay,
} from '../types';

export interface PortalSettings {
    requests_enabled: boolean;
    communications_enabled: boolean;
    services_enabled: boolean;
}

const DEFAULT_PORTAL_SETTINGS: PortalSettings = {
    requests_enabled: true,
    communications_enabled: true,
    services_enabled: true,
};

interface DataStore {
    // ─── Estructura ───────────────────────────────────────────────
    courses: Course[];
    billingPeriods: BillingPeriod[];
    centers: Center[];
    activities: Activity[];
    activityGroups: ActivityGroup[];
    specialDays: SpecialDay[];

    /** Curso activo. Casi todas las pantallas filtran por él. */
    currentCourseId: string | null;

    // ─── Personas ─────────────────────────────────────────────────
    children: Child[];
    childMedicalInfo: Record<string, ChildMedicalInfo>;
    families: Family[];
    childFamilies: ChildFamily[];
    staff: Staff[];
    staffAvailability: StaffAvailability[];
    staffAssignments: StaffAssignment[];

    // ─── Operativa ────────────────────────────────────────────────
    enrollments: Enrollment[];
    attendance: DailyAttendance[];
    incidents: Incident[];
    alerts: Alert[];
    communications: Communication[];
    absenceNotifications: AbsenceNotification[];

    // ─── Facturación ──────────────────────────────────────────────
    charges: EnrollmentCharge[];
    invoices: Invoice[];

    portalSettings: PortalSettings;
    setPortalSettings: (s: PortalSettings) => void;

    loading: {
        children: boolean;
        staff: boolean;
        attendance: boolean;
        incidents: boolean;
        alerts: boolean;
        communications: boolean;
        centers: boolean;
        billing: boolean;
    };

    // ─── Acciones: estructura ─────────────────────────────────────
    setCourses: (courses: Course[]) => void;
    addCourse: (course: Course) => void;
    updateCourse: (id: string, data: Partial<Course>) => void;
    deleteCourse: (id: string) => void;
    setCurrentCourseId: (id: string | null) => void;

    setBillingPeriods: (periods: BillingPeriod[]) => void;
    addBillingPeriod: (period: BillingPeriod) => void;
    updateBillingPeriod: (id: string, data: Partial<BillingPeriod>) => void;
    deleteBillingPeriod: (id: string) => void;

    setCenters: (centers: Center[]) => void;
    addCenter: (center: Center) => void;
    updateCenter: (id: string, data: Partial<Center>) => void;
    deleteCenter: (id: string) => void;

    setActivities: (activities: Activity[]) => void;
    addActivity: (activity: Activity) => void;
    updateActivity: (id: string, data: Partial<Activity>) => void;
    deleteActivity: (id: string) => void;

    setActivityGroups: (groups: ActivityGroup[]) => void;
    addActivityGroup: (group: ActivityGroup) => void;
    addActivityGroups: (groups: ActivityGroup[]) => void;
    updateActivityGroup: (id: string, data: Partial<ActivityGroup>) => void;
    deleteActivityGroup: (id: string) => void;
    deleteActivityGroups: (ids: string[]) => void;

    setSpecialDays: (days: SpecialDay[]) => void;
    addSpecialDay: (day: SpecialDay) => void;
    deleteSpecialDay: (id: string) => void;

    // ─── Acciones: personas ───────────────────────────────────────
    setChildren: (children: Child[]) => void;
    addChild: (child: Child) => void;
    addChildren: (children: Child[]) => void;
    updateChild: (id: string, data: Partial<Child>) => void;
    deleteChild: (id: string) => void;

    setChildMedicalInfo: (childId: string, info: ChildMedicalInfo) => void;
    setBulkChildMedicalInfo: (infos: ChildMedicalInfo[]) => void;

    setFamilies: (families: Family[]) => void;
    addFamily: (family: Family) => void;
    updateFamily: (id: string, data: Partial<Family>) => void;
    deleteFamily: (id: string) => void;

    setChildFamilies: (childFamilies: ChildFamily[]) => void;
    addChildFamily: (cf: ChildFamily) => void;

    setStaff: (staff: Staff[]) => void;
    addStaff: (staff: Staff) => void;
    updateStaff: (id: string, data: Partial<Staff>) => void;
    deleteStaff: (id: string) => void;

    setStaffAvailability: (availability: StaffAvailability[]) => void;
    addStaffAvailability: (record: StaffAvailability) => void;
    updateStaffAvailability: (id: string, data: Partial<StaffAvailability>) => void;
    deleteStaffAvailability: (id: string) => void;

    setStaffAssignments: (assignments: StaffAssignment[]) => void;
    addStaffAssignment: (assignment: StaffAssignment) => void;
    updateStaffAssignment: (id: string, data: Partial<StaffAssignment>) => void;
    deleteStaffAssignment: (id: string) => void;

    // ─── Acciones: operativa ──────────────────────────────────────
    setEnrollments: (enrollments: Enrollment[]) => void;
    addEnrollment: (enrollment: Enrollment) => void;
    addEnrollments: (enrollments: Enrollment[]) => void;
    updateEnrollment: (id: string, data: Partial<Enrollment>) => void;
    deleteEnrollment: (id: string) => void;

    setAttendance: (attendance: DailyAttendance[]) => void;
    addAttendance: (attendance: DailyAttendance) => void;
    updateAttendance: (id: string, data: Partial<DailyAttendance>) => void;

    setIncidents: (incidents: Incident[]) => void;
    addIncident: (incident: Incident) => void;
    updateIncident: (id: string, data: Partial<Incident>) => void;

    setAlerts: (alerts: Alert[]) => void;
    addAlert: (alert: Alert) => void;
    updateAlert: (id: string, data: Partial<Alert>) => void;
    acknowledgeAlert: (id: string, userId: string) => void;
    resolveAlert: (id: string, userId: string) => void;
    removeAlert: (id: string) => void;
    clearAlerts: () => void;

    setCommunications: (communications: Communication[]) => void;
    addCommunication: (communication: Communication) => void;
    updateCommunication: (id: string, data: Partial<Communication>) => void;
    removeCommunication: (id: string) => void;

    setAbsenceNotifications: (notifications: AbsenceNotification[]) => void;
    addAbsenceNotification: (notification: AbsenceNotification) => void;
    updateAbsenceNotification: (id: string, data: Partial<AbsenceNotification>) => void;

    // ─── Acciones: facturación ────────────────────────────────────
    setCharges: (charges: EnrollmentCharge[]) => void;
    updateCharge: (id: string, data: Partial<EnrollmentCharge>) => void;
    setInvoices: (invoices: Invoice[]) => void;
    addInvoice: (invoice: Invoice) => void;
    updateInvoice: (id: string, data: Partial<Invoice>) => void;

    setLoading: (key: keyof DataStore['loading'], value: boolean) => void;

    // ─── Selectores ───────────────────────────────────────────────
    getCurrentCourse: () => Course | undefined;
    getChildById: (id: string) => Child | undefined;
    getCenterById: (id: string) => Center | undefined;
    getActivityById: (id: string) => Activity | undefined;
    getActivityGroupById: (id: string) => ActivityGroup | undefined;
    getFamiliesByChildId: (childId: string) => Family[];
    /** Grupos de un centro en el curso activo. */
    getGroupsByCenter: (centerId: string) => ActivityGroup[];
    /** Grupos de una actividad en el curso activo, en todos los centros. */
    getGroupsByActivity: (activityId: string) => ActivityGroup[];
    /** Centros donde una actividad está desplegada en el curso activo. */
    getCentersWithActivity: (activityId: string) => Center[];
    getChildrenByGroup: (groupId: string) => Child[];
    getEnrollmentsByGroup: (groupId: string) => Enrollment[];
    getEnrollmentsByChild: (childId: string) => Enrollment[];
    /** Grupos que tienen sesión un día concreto (ISO weekday). */
    getGroupsOnWeekday: (weekday: number, centerId?: string) => ActivityGroup[];
    getActiveAlerts: () => Alert[];
    getAlertsByPriority: (priority: string) => Alert[];
    getStaffAvailability: (staffId: string) => StaffAvailability[];
    getAttendanceByDate: (date: string, groupId?: string) => DailyAttendance[];
    getChildAttendance: (childId: string) => DailyAttendance[];
    getIncidentsByChild: (childId: string) => Incident[];
    getUnresolvedIncidents: () => Incident[];
    getPeriodsByCourse: (courseId: string) => BillingPeriod[];
    getChargesByPeriod: (periodId: string) => EnrollmentCharge[];
}

export const useDataStore = create<DataStore>()(
    persist(
        (set, get) => ({
            // Estado inicial
            courses: [],
            billingPeriods: [],
            centers: [],
            activities: [],
            activityGroups: [],
            specialDays: [],
            currentCourseId: null,

            children: [],
            childMedicalInfo: {},
            families: [],
            childFamilies: [],
            staff: [],
            staffAvailability: [],
            staffAssignments: [],

            enrollments: [],
            attendance: [],
            incidents: [],
            alerts: [],
            communications: [],
            absenceNotifications: [],

            charges: [],
            invoices: [],

            portalSettings: DEFAULT_PORTAL_SETTINGS,
            setPortalSettings: (s) => set({ portalSettings: s }),

            loading: {
                children: false,
                staff: false,
                attendance: false,
                incidents: false,
                alerts: false,
                communications: false,
                centers: false,
                billing: false,
            },

            // ─── Estructura ───────────────────────────────────────
            setCourses: (courses) => set({ courses }),
            addCourse: (course) => set((state) => ({ courses: [...state.courses, course] })),
            updateCourse: (id, data) => set((state) => ({
                courses: state.courses.map(c => c.id === id ? { ...c, ...data } : c),
            })),
            deleteCourse: (id) => set((state) => ({ courses: state.courses.filter(c => c.id !== id) })),
            setCurrentCourseId: (id) => set({ currentCourseId: id }),

            setBillingPeriods: (billingPeriods) => set({ billingPeriods }),
            addBillingPeriod: (period) => set((state) => ({
                billingPeriods: [...state.billingPeriods, period],
            })),
            updateBillingPeriod: (id, data) => set((state) => ({
                billingPeriods: state.billingPeriods.map(p => p.id === id ? { ...p, ...data } : p),
            })),
            deleteBillingPeriod: (id) => set((state) => ({
                billingPeriods: state.billingPeriods.filter(p => p.id !== id),
            })),

            setCenters: (centers) => set({ centers }),
            addCenter: (center) => set((state) => ({ centers: [...state.centers, center] })),
            updateCenter: (id, data) => set((state) => ({
                centers: state.centers.map(c => c.id === id ? { ...c, ...data } : c),
            })),
            deleteCenter: (id) => set((state) => ({ centers: state.centers.filter(c => c.id !== id) })),

            setActivities: (activities) => set({ activities }),
            addActivity: (activity) => set((state) => ({ activities: [...state.activities, activity] })),
            updateActivity: (id, data) => set((state) => ({
                activities: state.activities.map(a => a.id === id ? { ...a, ...data } : a),
            })),
            deleteActivity: (id) => set((state) => ({
                activities: state.activities.filter(a => a.id !== id),
                activityGroups: state.activityGroups.filter(g => g.activity_id !== id),
            })),

            setActivityGroups: (activityGroups) => set({ activityGroups }),
            addActivityGroup: (group) => set((state) => ({
                activityGroups: [...state.activityGroups, group],
            })),
            addActivityGroups: (groups) => set((state) => {
                // Idempotente: el despliegue masivo puede devolver grupos ya existentes.
                const existing = new Set(state.activityGroups.map(g => g.id));
                const fresh = groups.filter(g => !existing.has(g.id));
                return { activityGroups: [...state.activityGroups, ...fresh] };
            }),
            updateActivityGroup: (id, data) => set((state) => ({
                activityGroups: state.activityGroups.map(g => g.id === id ? { ...g, ...data } : g),
            })),
            deleteActivityGroup: (id) => set((state) => ({
                activityGroups: state.activityGroups.filter(g => g.id !== id),
            })),
            deleteActivityGroups: (ids) => set((state) => {
                const toRemove = new Set(ids);
                return { activityGroups: state.activityGroups.filter(g => !toRemove.has(g.id)) };
            }),

            setSpecialDays: (specialDays) => set({ specialDays }),
            addSpecialDay: (day) => set((state) => ({ specialDays: [...state.specialDays, day] })),
            deleteSpecialDay: (id) => set((state) => ({
                specialDays: state.specialDays.filter(d => d.id !== id),
            })),

            // ─── Personas ─────────────────────────────────────────
            setChildren: (children) => set({ children }),
            addChild: (child) => set((state) => ({ children: [...state.children, child] })),
            addChildren: (newChildren) => set((state) => ({
                children: [...state.children, ...newChildren],
            })),
            updateChild: (id, data) => set((state) => ({
                children: state.children.map(c => c.id === id ? { ...c, ...data } : c),
            })),
            deleteChild: (id) => set((state) => ({ children: state.children.filter(c => c.id !== id) })),

            setChildMedicalInfo: (childId, info) => set((state) => ({
                childMedicalInfo: { ...state.childMedicalInfo, [childId]: info },
            })),
            setBulkChildMedicalInfo: (infos) => set(() => ({
                childMedicalInfo: Object.fromEntries(infos.map(info => [info.child_id, info])),
            })),

            setFamilies: (families) => set({ families }),
            addFamily: (family) => set((state) => ({ families: [...state.families, family] })),
            updateFamily: (id, data) => set((state) => ({
                families: state.families.map(f => f.id === id ? { ...f, ...data } : f),
            })),
            deleteFamily: (id) => set((state) => ({ families: state.families.filter(f => f.id !== id) })),

            setChildFamilies: (childFamilies) => set({ childFamilies }),
            addChildFamily: (cf) => set((state) => ({ childFamilies: [...state.childFamilies, cf] })),

            setStaff: (staff) => set({ staff }),
            addStaff: (member) => set((state) => ({ staff: [...state.staff, member] })),
            updateStaff: (id, data) => set((state) => ({
                staff: state.staff.map(s => s.id === id ? { ...s, ...data } : s),
            })),
            deleteStaff: (id) => set((state) => ({ staff: state.staff.filter(s => s.id !== id) })),

            setStaffAvailability: (availability) => set({ staffAvailability: availability }),
            addStaffAvailability: (record) => set((state) => ({
                staffAvailability: [...state.staffAvailability, record],
            })),
            updateStaffAvailability: (id, data) => set((state) => ({
                staffAvailability: state.staffAvailability.map(sa => sa.id === id ? { ...sa, ...data } : sa),
            })),
            deleteStaffAvailability: (id) => set((state) => ({
                staffAvailability: state.staffAvailability.filter(sa => sa.id !== id),
            })),

            setStaffAssignments: (assignments) => set({ staffAssignments: assignments }),
            addStaffAssignment: (assignment) => set((state) => ({
                staffAssignments: [...state.staffAssignments, assignment],
            })),
            updateStaffAssignment: (id, data) => set((state) => ({
                staffAssignments: state.staffAssignments.map(a => a.id === id ? { ...a, ...data } : a),
            })),
            deleteStaffAssignment: (id) => set((state) => ({
                staffAssignments: state.staffAssignments.filter(a => a.id !== id),
            })),

            // ─── Operativa ────────────────────────────────────────
            setEnrollments: (enrollments) => set({ enrollments }),
            addEnrollment: (enrollment) => set((state) => ({
                enrollments: [...state.enrollments, enrollment],
            })),
            addEnrollments: (list) => set((state) => ({
                enrollments: [...state.enrollments, ...list],
            })),
            updateEnrollment: (id, data) => set((state) => ({
                enrollments: state.enrollments.map(e => e.id === id ? { ...e, ...data } : e),
            })),
            deleteEnrollment: (id) => set((state) => ({
                enrollments: state.enrollments.filter(e => e.id !== id),
            })),

            setAttendance: (attendance) => set({ attendance }),
            addAttendance: (record) => set((state) => ({ attendance: [...state.attendance, record] })),
            updateAttendance: (id, data) => set((state) => ({
                attendance: state.attendance.map(a => a.id === id ? { ...a, ...data } : a),
            })),

            setIncidents: (incidents) => set({ incidents }),
            addIncident: (incident) => set((state) => ({ incidents: [...state.incidents, incident] })),
            updateIncident: (id, data) => set((state) => ({
                incidents: state.incidents.map(i => i.id === id ? { ...i, ...data } : i),
            })),

            setAlerts: (alerts) => set({ alerts }),
            addAlert: (alert) => set((state) => ({ alerts: [...state.alerts, alert] })),
            updateAlert: (id, data) => set((state) => ({
                alerts: state.alerts.map(a => a.id === id ? { ...a, ...data } : a),
            })),
            acknowledgeAlert: (id, userId) => set((state) => ({
                alerts: state.alerts.map(a => a.id === id ? {
                    ...a,
                    status: 'acknowledged' as const,
                    acknowledged_by: userId,
                    acknowledged_at: new Date().toISOString(),
                } : a),
            })),
            resolveAlert: (id, userId) => set((state) => ({
                alerts: state.alerts.map(a => a.id === id ? {
                    ...a,
                    status: 'resolved' as const,
                    resolved_by: userId,
                    resolved_at: new Date().toISOString(),
                } : a),
            })),
            removeAlert: (id) => set((state) => ({ alerts: state.alerts.filter(a => a.id !== id) })),
            clearAlerts: () => set({ alerts: [] }),

            setCommunications: (communications) => set({ communications }),
            addCommunication: (communication) => set((state) => ({
                communications: [...state.communications, communication],
            })),
            updateCommunication: (id, data) => set((state) => ({
                communications: state.communications.map(c => c.id === id ? { ...c, ...data } : c),
            })),
            removeCommunication: (id) => set((state) => ({
                communications: state.communications.filter(c => c.id !== id),
            })),

            setAbsenceNotifications: (notifications) => set({ absenceNotifications: notifications }),
            addAbsenceNotification: (notification) => set((state) => ({
                absenceNotifications: [...state.absenceNotifications, notification],
            })),
            updateAbsenceNotification: (id, data) => set((state) => ({
                absenceNotifications: state.absenceNotifications.map(n => n.id === id ? { ...n, ...data } : n),
            })),

            // ─── Facturación ──────────────────────────────────────
            setCharges: (charges) => set({ charges }),
            updateCharge: (id, data) => set((state) => ({
                charges: state.charges.map(c => c.id === id ? { ...c, ...data } : c),
            })),
            setInvoices: (invoices) => set({ invoices }),
            addInvoice: (invoice) => set((state) => ({ invoices: [...state.invoices, invoice] })),
            updateInvoice: (id, data) => set((state) => ({
                invoices: state.invoices.map(i => i.id === id ? { ...i, ...data } : i),
            })),

            setLoading: (key, value) => set((state) => ({
                loading: { ...state.loading, [key]: value },
            })),

            // ─── Selectores ───────────────────────────────────────
            getCurrentCourse: () => {
                const { courses, currentCourseId } = get();
                return courses.find(c => c.id === currentCourseId)
                    ?? courses.find(c => c.is_current);
            },

            getChildById: (id) => get().children.find(c => c.id === id),
            getCenterById: (id) => get().centers.find(c => c.id === id),
            getActivityById: (id) => get().activities.find(a => a.id === id),
            getActivityGroupById: (id) => get().activityGroups.find(g => g.id === id),

            getFamiliesByChildId: (childId) => {
                const links = get().childFamilies.filter(cf => cf.child_id === childId);
                const familyIds = new Set(links.map(cf => cf.family_id));
                return get().families.filter(f => familyIds.has(f.id));
            },

            getGroupsByCenter: (centerId) => {
                const courseId = get().getCurrentCourse()?.id;
                return get().activityGroups.filter(
                    g => g.center_id === centerId && (!courseId || g.course_id === courseId)
                );
            },

            getGroupsByActivity: (activityId) => {
                const courseId = get().getCurrentCourse()?.id;
                return get().activityGroups.filter(
                    g => g.activity_id === activityId && (!courseId || g.course_id === courseId)
                );
            },

            getCentersWithActivity: (activityId) => {
                const groups = get().getGroupsByActivity(activityId);
                const centerIds = new Set(groups.map(g => g.center_id));
                return get().centers.filter(c => centerIds.has(c.id));
            },

            getEnrollmentsByGroup: (groupId) =>
                get().enrollments.filter(e => e.activity_group_id === groupId),

            getChildrenByGroup: (groupId) => {
                const childIds = new Set(
                    get().enrollments
                        .filter(e => e.activity_group_id === groupId)
                        .map(e => e.child_id)
                );
                return get().children.filter(c => childIds.has(c.id));
            },

            getEnrollmentsByChild: (childId) =>
                get().enrollments.filter(e => e.child_id === childId),

            getGroupsOnWeekday: (weekday, centerId) => {
                const courseId = get().getCurrentCourse()?.id;
                return get().activityGroups.filter(g =>
                    (g.weekdays ?? []).includes(weekday as never)
                    && (!courseId || g.course_id === courseId)
                    && (!centerId || g.center_id === centerId)
                    && g.status !== 'cancelled'
                );
            },

            getActiveAlerts: () => get().alerts.filter(
                a => a.status === 'active' || a.status === 'acknowledged'
            ),

            getAlertsByPriority: (priority) => get().alerts.filter(a => a.priority === priority),

            getStaffAvailability: (staffId) =>
                get().staffAvailability.filter(sa => sa.staff_id === staffId),

            getAttendanceByDate: (date, groupId) =>
                get().attendance.filter(
                    a => a.date === date && (!groupId || a.activity_group_id === groupId)
                ),

            getChildAttendance: (childId) => {
                const enrollmentIds = new Set(
                    get().enrollments.filter(e => e.child_id === childId).map(e => e.id)
                );
                return get().attendance.filter(a => enrollmentIds.has(a.enrollment_id));
            },

            getIncidentsByChild: (childId) => get().incidents.filter(i => i.child_id === childId),

            getUnresolvedIncidents: () =>
                get().incidents.filter(i => i.status !== 'resolved' && i.status !== 'closed'),

            getPeriodsByCourse: (courseId) =>
                get().billingPeriods
                    .filter(p => p.course_id === courseId)
                    .sort((a, b) => a.period_number - b.period_number),

            getChargesByPeriod: (periodId) =>
                get().charges.filter(c => c.billing_period_id === periodId),
        }),
        {
            name: 'llumya-data',
            partialize: (state) => ({
                courses: state.courses,
                billingPeriods: state.billingPeriods,
                centers: state.centers,
                activities: state.activities,
                activityGroups: state.activityGroups,
                specialDays: state.specialDays,
                currentCourseId: state.currentCourseId,
                children: state.children,
                childMedicalInfo: state.childMedicalInfo,
                families: state.families,
                childFamilies: state.childFamilies,
                staff: state.staff,
                staffAvailability: state.staffAvailability,
                staffAssignments: state.staffAssignments,
                enrollments: state.enrollments,
                communications: state.communications,
                portalSettings: state.portalSettings,
            }),
        }
    )
);
