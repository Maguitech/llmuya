import { useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { Building2, Calendar, Users, Star, ClipboardList } from 'lucide-react';

export function MyAssignmentsPage() {
    const { user } = useAuth();
    const { staff, staffAssignments, weeks, groups, camps, enrollments } = useDataStore();

    const staffMember = useMemo(
        () => staff.find(s => s.user_id === user?.id),
        [staff, user?.id]
    );

    // All assignments for this staff member, grouped by camp → week → groups
    const assignmentsByCamp = useMemo(() => {
        if (!staffMember) return [];

        const myAssignments = staffAssignments.filter(a => a.staff_id === staffMember.id);

        // Build a map: campId → { camp, weeks: { weekId → { week, groups, isLead } } }
        const campMap = new Map<string, {
            camp: typeof camps[0];
            weekEntries: {
                week: typeof weeks[0];
                assignedGroups: typeof groups;
                isLead: boolean;
            }[];
        }>();

        for (const assignment of myAssignments) {
            const group = groups.find(g => g.id === assignment.group_id);
            const week = weeks.find(w => w.id === assignment.week_id);
            if (!group || !week) continue;

            const camp = camps.find(c => c.id === group.camp_id);
            if (!camp) continue;

            if (!campMap.has(camp.id)) {
                campMap.set(camp.id, { camp, weekEntries: [] });
            }
            const campEntry = campMap.get(camp.id)!;

            let weekEntry = campEntry.weekEntries.find(we => we.week.id === week.id);
            if (!weekEntry) {
                weekEntry = { week, assignedGroups: [], isLead: false };
                campEntry.weekEntries.push(weekEntry);
            }
            weekEntry.assignedGroups.push(group);
            if (assignment.is_lead) weekEntry.isLead = true;
        }

        // Sort weeks by week_number
        for (const entry of campMap.values()) {
            entry.weekEntries.sort((a, b) => a.week.week_number - b.week.week_number);
        }

        return [...campMap.values()];
    }, [staffMember, staffAssignments, groups, weeks, camps]);

    const today = new Date().toISOString().split('T')[0];

    const getWeekStatus = (week: typeof weeks[0]) => {
        if (today < week.start_date) return 'upcoming';
        if (today > week.end_date) return 'past';
        return 'active';
    };

    const getChildCount = (groupId: string) =>
        enrollments.filter(e => e.group_id === groupId && !['cancelled', 'completed'].includes(e.status)).length;

    const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });

    if (!staffMember) {
        return (
            <div className="flex items-center justify-center py-24 text-gray-400">
                <div className="text-center">
                    <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-40" />
                    <p className="text-sm">No se encontró tu registro de personal.</p>
                </div>
            </div>
        );
    }

    if (assignmentsByCamp.length === 0) {
        return (
            <div className="space-y-4 animate-fadeIn">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Mis Asignaciones</h1>
                    <p className="text-gray-500 mt-1">Centros y grupos a tu cargo</p>
                </div>
                <div className="card text-center py-16 text-gray-400">
                    <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-40" />
                    <p>No tienes asignaciones registradas.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fadeIn">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">Mis Asignaciones</h1>
                <p className="text-gray-500 mt-1">Centros y grupos a tu cargo</p>
            </div>

            {assignmentsByCamp.map(({ camp, weekEntries }) => (
                <div key={camp.id} className="card space-y-4">
                    {/* Camp header */}
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center flex-shrink-0">
                            <Building2 className="w-5 h-5 text-indigo-600" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-gray-900">{camp.name}</h2>
                            {camp.location && <p className="text-sm text-gray-500">{camp.location}</p>}
                        </div>
                        <span className="ml-auto text-sm text-gray-400">
                            {weekEntries.length} semana{weekEntries.length !== 1 ? 's' : ''}
                        </span>
                    </div>

                    {/* Weeks */}
                    <div className="space-y-3">
                        {weekEntries.map(({ week, assignedGroups, isLead }) => {
                            const status = getWeekStatus(week);
                            return (
                                <div
                                    key={week.id}
                                    className={`rounded-xl border p-4 ${
                                        status === 'active'
                                            ? 'border-green-200 bg-green-50'
                                            : status === 'upcoming'
                                            ? 'border-blue-100 bg-blue-50/50'
                                            : 'border-gray-100 bg-gray-50 opacity-70'
                                    }`}
                                >
                                    {/* Week header */}
                                    <div className="flex items-center gap-2 mb-3">
                                        <Calendar className={`w-4 h-4 flex-shrink-0 ${
                                            status === 'active' ? 'text-green-600' :
                                            status === 'upcoming' ? 'text-blue-500' : 'text-gray-400'
                                        }`} />
                                        <span className="font-medium text-gray-900 text-sm">
                                            {week.name || `Semana ${week.week_number}`}
                                        </span>
                                        <span className="text-xs text-gray-500">
                                            {fmt(week.start_date)} – {fmt(week.end_date)}
                                        </span>
                                        {status === 'active' && (
                                            <span className="ml-auto px-2 py-0.5 bg-green-200 text-green-800 text-xs font-medium rounded-full">
                                                En curso
                                            </span>
                                        )}
                                        {isLead && (
                                            <span className={`${status === 'active' ? '' : 'ml-auto'} flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-700 text-xs font-medium rounded-full`}>
                                                <Star className="w-3 h-3" /> Responsable
                                            </span>
                                        )}
                                    </div>

                                    {/* Groups */}
                                    <div className="flex flex-wrap gap-2">
                                        {assignedGroups.map(group => {
                                            const count = getChildCount(group.id);
                                            return (
                                                <div
                                                    key={group.id}
                                                    className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-gray-200 text-sm"
                                                >
                                                    <span
                                                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                                        style={{ backgroundColor: group.color ?? '#94a3b8' }}
                                                    />
                                                    <span className="font-medium text-gray-800">{group.name}</span>
                                                    {group.age_min != null && group.age_max != null && (
                                                        <span className="text-gray-400 text-xs">{group.age_min}–{group.age_max} anys</span>
                                                    )}
                                                    <span className="flex items-center gap-1 text-gray-500 text-xs border-l border-gray-200 pl-2">
                                                        <Users className="w-3 h-3" />
                                                        {count}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
}
