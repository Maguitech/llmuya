import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useDataStore } from '../stores/dataStore';

export type AttendanceScopeMode = 'admin' | 'lead' | 'monitor' | 'none';

export interface AttendanceScope {
    mode: AttendanceScopeMode;
    /** Camp IDs the user can see. Empty only when mode === 'none'. */
    campIds: string[];
    /** Group IDs visible within those camps. null = all groups (admin or lead). */
    visibleGroupIds: string[] | null;
    /** Pre-selected camp ID when the user has exactly one camp. */
    autoSelectedCampId: string | null;
    /** Label shown as context banner for monitor/lead view. */
    contextLabel: string;
}

const ADMIN_ROLES = new Set(['super_admin', 'admin']);

export function useAttendanceScope(): AttendanceScope {
    const { user } = useAuth();
    const { staff, staffAssignments, weeks, groups, camps } = useDataStore();

    return useMemo((): AttendanceScope => {
        const noScope: AttendanceScope = {
            mode: 'none',
            campIds: [],
            visibleGroupIds: null,
            autoSelectedCampId: null,
            contextLabel: '',
        };

        if (!user) return noScope;

        // Admins see everything
        if (ADMIN_ROLES.has(user.role)) {
            return {
                mode: 'admin',
                campIds: camps.map(c => c.id),
                visibleGroupIds: null,
                autoSelectedCampId: camps.length === 1 ? camps[0].id : null,
                contextLabel: '',
            };
        }

        // Find the staff record for this auth user
        const staffMember = staff.find(s => s.user_id === user.id);
        if (!staffMember) return noScope;

        // Coordinators: scoped to their assigned camps (any week of the season),
        // acting as lead (all groups visible) within those camps.
        if (user.role === 'coordinator') {
            const myAssignments = staffAssignments.filter(a => a.staff_id === staffMember.id);
            const campIdSet = new Set<string>();
            for (const a of myAssignments) {
                if (a.group_id) {
                    const g = groups.find(g => g.id === a.group_id);
                    if (g) campIdSet.add(g.camp_id);
                }
                if (a.week_id) {
                    const w = weeks.find(w => w.id === a.week_id);
                    if (w) campIdSet.add(w.camp_id);
                }
            }
            const coordCampIds = [...campIdSet];
            if (coordCampIds.length === 0) return noScope;

            const coordCampNames = coordCampIds
                .map(id => camps.find(c => c.id === id)?.name)
                .filter(Boolean)
                .join(', ');
            return {
                mode: 'lead',
                campIds: coordCampIds,
                visibleGroupIds: null,
                autoSelectedCampId: coordCampIds.length === 1 ? coordCampIds[0] : null,
                contextLabel: `${coordCampNames} · Coordinación`,
            };
        }

        // Find the currently active week (today falls within start_date..end_date)
        const today = new Date().toISOString().split('T')[0];
        const activeWeek = weeks.find(w => w.start_date <= today && w.end_date >= today);
        if (!activeWeek) return noScope;

        // Filter assignments for this staff member in the active week
        const activeAssignments = staffAssignments.filter(
            a => a.staff_id === staffMember.id && a.week_id === activeWeek.id
        );
        if (activeAssignments.length === 0) return noScope;

        // Resolve camps from groups
        const assignedGroupIds = activeAssignments.map(a => a.group_id);
        const assignedGroups = groups.filter(g => assignedGroupIds.includes(g.id));
        const assignedCampIds = [...new Set(assignedGroups.map(g => g.camp_id))];

        const isLead = activeAssignments.some(a => a.is_lead);

        // Build context label
        const campNames = assignedCampIds
            .map(id => camps.find(c => c.id === id)?.name)
            .filter(Boolean)
            .join(', ');
        const weekLabel = activeWeek.name || `Semana ${activeWeek.week_number}`;
        const contextLabel = `${campNames} · ${weekLabel}`;

        if (isLead) {
            return {
                mode: 'lead',
                campIds: assignedCampIds,
                visibleGroupIds: null, // Lead sees all groups in their camp
                autoSelectedCampId: assignedCampIds.length === 1 ? assignedCampIds[0] : null,
                contextLabel,
            };
        }

        return {
            mode: 'monitor',
            campIds: assignedCampIds,
            visibleGroupIds: assignedGroupIds,
            autoSelectedCampId: assignedCampIds.length === 1 ? assignedCampIds[0] : null,
            contextLabel,
        };
    }, [user, staff, staffAssignments, weeks, groups, camps]);
}
