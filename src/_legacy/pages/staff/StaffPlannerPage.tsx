import { useState, useMemo, useRef, useEffect } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { toast } from '../../components/ui/feedback';
import { sendPush } from '../../lib/pushUtils';
import type { StaffAssignment } from '../../types';
import {
    Users,
    Search,
    Star,
    X,
    Copy,
    ChevronDown,
    Loader2,
    Building2,
    UserCheck,
    Check,
} from 'lucide-react';

const ROLE_LABELS: Record<string, string> = {
    super_admin: 'Super Admin',
    admin: 'Administrador',
    coordinator: 'Coordinador',
    monitor: 'Monitor',
    kitchen_staff: 'Cocina',
    driver: 'Transporte',
    medical_staff: 'Sanitario',
    viewer: 'Observador',
};

const ROLE_BADGE: Record<string, string> = {
    super_admin: 'bg-purple-100 text-purple-700',
    admin: 'bg-purple-100 text-purple-700',
    coordinator: 'bg-blue-100 text-blue-700',
    monitor: 'bg-green-100 text-green-700',
    kitchen_staff: 'bg-orange-100 text-orange-700',
    driver: 'bg-yellow-100 text-yellow-700',
    medical_staff: 'bg-red-100 text-red-700',
    viewer: 'bg-gray-100 text-gray-600',
};

interface StaffPlannerProps {
    /** If provided, locks the planner to this camp (no camp selector shown) */
    campId?: string;
}

interface GroupDropdownProps {
    groups: { id: string; name: string; color?: string | null }[];
    currentGroupId?: string;
    placeholder?: string;
    onSelect: (groupId: string) => void;
    disabled?: boolean;
}

function GroupDropdown({ groups, currentGroupId, placeholder = 'Seleccionar grupo', onSelect, disabled }: GroupDropdownProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const current = groups.find(g => g.id === currentGroupId);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen(o => !o)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm border transition-colors ${
                    disabled
                        ? 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed'
                        : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400 hover:bg-indigo-50 cursor-pointer'
                }`}
            >
                {current ? (
                    <>
                        <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: current.color ?? '#6366f1' }}
                        />
                        <span className="font-medium">{current.name}</span>
                    </>
                ) : (
                    <span className="text-gray-400">{placeholder}</span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-gray-400 ml-0.5" />
            </button>

            {open && (
                <div className="absolute z-50 top-full left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg min-w-40 py-1 animate-fadeIn">
                    {groups.map(g => (
                        <button
                            key={g.id}
                            type="button"
                            onClick={() => { onSelect(g.id); setOpen(false); }}
                            className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-indigo-50 transition-colors text-left ${
                                g.id === currentGroupId ? 'bg-indigo-50 text-indigo-700 font-medium' : 'text-gray-700'
                            }`}
                        >
                            <span
                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: g.color ?? '#6366f1' }}
                            />
                            {g.name}
                            {g.id === currentGroupId && <Check className="w-3.5 h-3.5 ml-auto text-indigo-600" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

interface CopyWeekPopoverProps {
    sourceWeekId: string;
    weeks: { id: string; name?: string | null; week_number: number; start_date: string; end_date: string }[];
    onCopy: (targetWeekIds: string[]) => void;
    onClose: () => void;
    loading: boolean;
}

function CopyWeekPopover({ sourceWeekId, weeks, onCopy, onClose, loading }: CopyWeekPopoverProps) {
    const [selected, setSelected] = useState<string[]>([]);
    const sourceWeek = weeks.find(w => w.id === sourceWeekId);
    const targetWeeks = weeks.filter(w => w.id !== sourceWeekId);

    const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });

    return (
        <div className="absolute z-50 right-0 top-full mt-2 bg-white border border-gray-200 rounded-xl shadow-xl w-72 p-4 animate-fadeIn">
            <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-gray-800">
                    Copiar desde {sourceWeek?.name ?? `Sem. ${sourceWeek?.week_number}`}
                </p>
                <button onClick={onClose} className="p-0.5 hover:bg-gray-100 rounded text-gray-400">
                    <X className="w-4 h-4" />
                </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">Selecciona las semanas destino (sin asignación previa)</p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto mb-4">
                {targetWeeks.length === 0 && (
                    <p className="text-xs text-gray-400 italic">No hay más semanas disponibles.</p>
                )}
                {targetWeeks.map(w => (
                    <label key={w.id} className="flex items-center gap-2.5 cursor-pointer group">
                        <input
                            type="checkbox"
                            className="accent-indigo-600 w-4 h-4"
                            checked={selected.includes(w.id)}
                            onChange={() =>
                                setSelected(prev =>
                                    prev.includes(w.id) ? prev.filter(id => id !== w.id) : [...prev, w.id]
                                )
                            }
                        />
                        <span className="text-sm text-gray-700 group-hover:text-indigo-700">
                            {w.name ?? `Semana ${w.week_number}`}
                            <span className="text-gray-400 ml-1 text-xs">{fmt(w.start_date)} – {fmt(w.end_date)}</span>
                        </span>
                    </label>
                ))}
            </div>
            <div className="flex gap-2">
                <button onClick={onClose} className="flex-1 btn-secondary text-sm py-1.5">
                    Cancelar
                </button>
                <button
                    disabled={selected.length === 0 || loading}
                    onClick={() => onCopy(selected)}
                    className="flex-1 btn-primary text-sm py-1.5 inline-flex items-center justify-center gap-1.5"
                >
                    {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                    Copiar ({selected.length})
                </button>
            </div>
        </div>
    );
}

export function StaffPlanner({ campId: fixedCampId }: StaffPlannerProps) {
    const { camps, groups, weeks, staff, staffAssignments, addStaffAssignment, updateStaffAssignment, deleteStaffAssignment } = useDataStore();

    const [search, setSearch] = useState('');
    const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
    const [selectedCampId, setSelectedCampId] = useState<string>(fixedCampId ?? '');
    const [saving, setSaving] = useState<Record<string, boolean>>({});  // weekId → loading
    const [copyWeekId, setCopyWeekId] = useState<string | null>(null);
    const [copyLoading, setCopyLoading] = useState(false);

    // When fixedCampId changes externally, sync
    useEffect(() => {
        if (fixedCampId) setSelectedCampId(fixedCampId);
    }, [fixedCampId]);

    // Auto-select first camp if none selected and no fixedCampId
    const activeCamps = useMemo(() => camps.filter(c => c.is_active), [camps]);
    useEffect(() => {
        if (!fixedCampId && !selectedCampId && activeCamps.length > 0) {
            setSelectedCampId(activeCamps[0].id);
        }
    }, [activeCamps, fixedCampId, selectedCampId]);

    const campGroups = useMemo(
        () => groups.filter(g => g.camp_id === selectedCampId),
        [groups, selectedCampId]
    );
    const campWeeks = useMemo(
        () => weeks.filter(w => w.camp_id === selectedCampId).sort((a, b) => a.week_number - b.week_number),
        [weeks, selectedCampId]
    );

    // Filtered staff list
    const filteredStaff = useMemo(() => {
        const q = search.toLowerCase();
        return staff.filter(
            s => s.full_name.toLowerCase().includes(q) || s.email?.toLowerCase().includes(q)
        );
    }, [staff, search]);

    const selectedMember = useMemo(
        () => staff.find(s => s.id === selectedStaffId),
        [staff, selectedStaffId]
    );

    // Assignments for the selected staff + selected camp
    const memberAssignments = useMemo(() => {
        if (!selectedStaffId) return [];
        return staffAssignments.filter(a => {
            if (a.staff_id !== selectedStaffId) return false;
            const group = groups.find(g => g.id === a.group_id);
            return group?.camp_id === selectedCampId;
        });
    }, [staffAssignments, selectedStaffId, selectedCampId, groups]);

    // weekId → assignment (at most one per staff+camp combo per week, since unique(staff_id, group_id, week_id)
    // A staff member could be in different groups per week, so we map week → assignments[]
    const assignmentsByWeek = useMemo(() => {
        const map = new Map<string, StaffAssignment[]>();
        memberAssignments.forEach(a => {
            if (!map.has(a.week_id)) map.set(a.week_id, []);
            map.get(a.week_id)!.push(a);
        });
        return map;
    }, [memberAssignments]);

    const fmt = (d: string) =>
        new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });

    // Count assignments per staff in the selected camp (for sidebar badges)
    const assignmentCountByCamp = useMemo(() => {
        const map = new Map<string, number>();
        staffAssignments.forEach(a => {
            const g = groups.find(gr => gr.id === a.group_id);
            if (g?.camp_id === selectedCampId) {
                map.set(a.staff_id, (map.get(a.staff_id) ?? 0) + 1);
            }
        });
        return map;
    }, [staffAssignments, groups, selectedCampId]);

    // --- OPERATIONS ---

    const setSavingWeek = (weekId: string, val: boolean) =>
        setSaving(prev => ({ ...prev, [weekId]: val }));

    const handleAssign = async (weekId: string, groupId: string) => {
        if (!selectedStaffId) return;
        setSavingWeek(weekId, true);
        try {
            const { data, error } = await supabase
                .from('staff_assignments')
                .insert({ staff_id: selectedStaffId, group_id: groupId, week_id: weekId })
                .select()
                .single();
            if (error) throw error;
            addStaffAssignment(data as StaffAssignment);
            // Push notification
            if (selectedMember?.user_id) {
                const camp = camps.find(c => c.id === selectedCampId);
                const group = campGroups.find(g => g.id === groupId);
                const week = campWeeks.find(w => w.id === weekId);
                sendPush({
                    organization_id: selectedMember.organization_id,
                    target: { type: 'user', user_id: selectedMember.user_id },
                    title: 'Nueva asignación',
                    body: `Has sido asignado/a a ${camp?.name ?? 'un centro'} · ${group?.name ?? 'un grupo'} (${week?.name ?? `Semana ${week?.week_number}`})`,
                    action_url: '/',
                    tag: 'assignment',
                });
            }
        } catch (err) {
            toast.error('Error al asignar: ' + (err instanceof Error ? err.message : err));
        } finally {
            setSavingWeek(weekId, false);
        }
    };

    const handleChangeGroup = async (assignmentId: string, newGroupId: string, weekId: string) => {
        setSavingWeek(weekId, true);
        try {
            const { error } = await supabase
                .from('staff_assignments')
                .update({ group_id: newGroupId })
                .eq('id', assignmentId);
            if (error) throw error;
            updateStaffAssignment(assignmentId, { group_id: newGroupId });
        } catch (err) {
            toast.error('Error al cambiar grupo: ' + (err instanceof Error ? err.message : err));
        } finally {
            setSavingWeek(weekId, false);
        }
    };

    const handleToggleLead = async (assignment: StaffAssignment) => {
        const newLead = !assignment.is_lead;
        setSavingWeek(assignment.week_id, true);
        try {
            const { error } = await supabase
                .from('staff_assignments')
                .update({ is_lead: newLead })
                .eq('id', assignment.id);
            if (error) throw error;
            updateStaffAssignment(assignment.id, { is_lead: newLead });
        } catch (err) {
            toast.error('Error: ' + (err instanceof Error ? err.message : err));
        } finally {
            setSavingWeek(assignment.week_id, false);
        }
    };

    const handleRemove = async (assignmentId: string, weekId: string) => {
        setSavingWeek(weekId, true);
        try {
            const { error } = await supabase
                .from('staff_assignments')
                .delete()
                .eq('id', assignmentId);
            if (error) throw error;
            deleteStaffAssignment(assignmentId);
        } catch (err) {
            toast.error('Error al quitar: ' + (err instanceof Error ? err.message : err));
        } finally {
            setSavingWeek(weekId, false);
        }
    };

    const handleCopyWeek = async (targetWeekIds: string[]) => {
        if (!copyWeekId || !selectedStaffId) return;
        const sourceAssignments = assignmentsByWeek.get(copyWeekId) ?? [];
        if (sourceAssignments.length === 0) return;

        setCopyLoading(true);
        try {
            const rows = targetWeekIds.flatMap(targetWeekId => {
                const existingWeekAssignments = assignmentsByWeek.get(targetWeekId) ?? [];
                return sourceAssignments
                    .filter(sa => !existingWeekAssignments.some(ea => ea.group_id === sa.group_id))
                    .map(sa => ({
                        staff_id: selectedStaffId,
                        group_id: sa.group_id,
                        week_id: targetWeekId,
                        is_lead: sa.is_lead,
                        role: sa.role,
                    }));
            });

            if (rows.length === 0) {
                toast.error('Las semanas seleccionadas ya tienen las mismas asignaciones de grupo.');
                return;
            }

            const { data, error } = await supabase
                .from('staff_assignments')
                .insert(rows)
                .select();
            if (error) throw error;
            (data as StaffAssignment[]).forEach(a => addStaffAssignment(a));
        } catch (err) {
            toast.error('Error al copiar: ' + (err instanceof Error ? err.message : err));
        } finally {
            setCopyLoading(false);
            setCopyWeekId(null);
        }
    };

    const camp = camps.find(c => c.id === selectedCampId);

    return (
        <div className="flex gap-0 h-full min-h-[520px] rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm">
            {/* ── LEFT PANEL: Staff list ── */}
            <div className="w-64 flex-shrink-0 border-r border-gray-200 flex flex-col bg-gray-50">
                {/* Search */}
                <div className="p-3 border-b border-gray-200">
                    <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Buscar monitor..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 bg-white"
                        />
                    </div>
                </div>

                {/* Staff list */}
                <div className="flex-1 overflow-y-auto">
                    {filteredStaff.length === 0 && (
                        <p className="text-xs text-gray-400 italic text-center py-6">Sin resultados</p>
                    )}
                    {filteredStaff.map(member => {
                        const count = assignmentCountByCamp.get(member.id) ?? 0;
                        const isSelected = selectedStaffId === member.id;
                        return (
                            <button
                                key={member.id}
                                type="button"
                                onClick={() => setSelectedStaffId(member.id)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-colors border-b border-gray-100 last:border-0 ${
                                    isSelected
                                        ? 'bg-indigo-50 border-l-4 border-l-indigo-500'
                                        : 'hover:bg-white border-l-4 border-l-transparent'
                                }`}
                            >
                                {/* Avatar */}
                                <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0 overflow-hidden">
                                    {member.photo_url
                                        ? <img src={member.photo_url} alt="" className="w-full h-full object-cover" />
                                        : <span className="text-xs font-bold text-gray-500">{member.full_name.charAt(0)}</span>
                                    }
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className={`text-sm font-medium truncate ${isSelected ? 'text-indigo-700' : 'text-gray-800'}`}>
                                        {member.full_name}
                                    </p>
                                    <p className="text-xs text-gray-400 truncate">
                                        {ROLE_LABELS[member.role] ?? member.role}
                                    </p>
                                </div>
                                {count > 0 && (
                                    <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${
                                        isSelected ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-200 text-gray-600'
                                    }`}>
                                        {count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Staff count */}
                <div className="px-3 py-2 border-t border-gray-200 text-xs text-gray-400">
                    {staff.length} miembros
                </div>
            </div>

            {/* ── RIGHT PANEL: Assignments ── */}
            <div className="flex-1 flex flex-col overflow-hidden">
                {/* Top bar: camp selector (only if not fixed) + member info */}
                <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-200 bg-white flex-shrink-0">
                    {!fixedCampId && (
                        <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-gray-400 flex-shrink-0" />
                            <select
                                value={selectedCampId}
                                onChange={e => setSelectedCampId(e.target.value)}
                                className="text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white font-medium text-gray-700"
                            >
                                <option value="">-- Seleccionar centro --</option>
                                {activeCamps.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {fixedCampId && camp && (
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                            <Building2 className="w-4 h-4 text-gray-400" />
                            <span className="font-semibold text-gray-800">{camp.name}</span>
                        </div>
                    )}
                    {selectedMember && (
                        <div className="ml-auto flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center overflow-hidden flex-shrink-0">
                                {selectedMember.photo_url
                                    ? <img src={selectedMember.photo_url} alt="" className="w-full h-full object-cover" />
                                    : <span className="text-xs font-bold text-gray-500">{selectedMember.full_name.charAt(0)}</span>
                                }
                            </div>
                            <div>
                                <p className="text-sm font-semibold text-gray-800">{selectedMember.full_name}</p>
                            </div>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ml-1 ${ROLE_BADGE[selectedMember.role] ?? 'bg-gray-100 text-gray-600'}`}>
                                {ROLE_LABELS[selectedMember.role] ?? selectedMember.role}
                            </span>
                        </div>
                    )}
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5">
                    {/* Empty state: no staff selected */}
                    {!selectedStaffId && (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3">
                            <UserCheck className="w-12 h-12 opacity-30" />
                            <p className="text-sm">Selecciona un monitor de la lista para ver sus asignaciones</p>
                        </div>
                    )}

                    {/* Empty state: no camp selected */}
                    {selectedStaffId && !selectedCampId && (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3">
                            <Building2 className="w-12 h-12 opacity-30" />
                            <p className="text-sm">Selecciona un centro para gestionar las asignaciones</p>
                        </div>
                    )}

                    {/* No groups configured */}
                    {selectedStaffId && selectedCampId && campGroups.length === 0 && (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2">
                            <Users className="w-10 h-10 opacity-30" />
                            <p className="text-sm">Este centro no tiene grupos configurados.</p>
                        </div>
                    )}

                    {/* No weeks configured */}
                    {selectedStaffId && selectedCampId && campGroups.length > 0 && campWeeks.length === 0 && (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2">
                            <p className="text-sm">Este centro no tiene semanas configuradas.</p>
                        </div>
                    )}

                    {/* Week rows */}
                    {selectedStaffId && selectedCampId && campGroups.length > 0 && campWeeks.length > 0 && (
                        <div className="space-y-2">
                            {campWeeks.map(week => {
                                const weekAssignments = assignmentsByWeek.get(week.id) ?? [];
                                const isLoading = saving[week.id];
                                const hasCopySource = copyWeekId === week.id;
                                const hasAssignments = weekAssignments.length > 0;

                                return (
                                    <div
                                        key={week.id}
                                        className={`rounded-xl border transition-colors ${
                                            hasAssignments
                                                ? 'border-indigo-100 bg-indigo-50/40'
                                                : 'border-gray-200 bg-white'
                                        }`}
                                    >
                                        {/* Week header */}
                                        <div className="flex items-center gap-3 px-4 py-2.5">
                                            <div className="flex-1 min-w-0">
                                                <span className="text-sm font-semibold text-gray-700">
                                                    {week.name ?? `Semana ${week.week_number}`}
                                                </span>
                                                <span className="text-xs text-gray-400 ml-2">
                                                    {fmt(week.start_date)} – {fmt(week.end_date)}
                                                </span>
                                            </div>

                                            {/* Copy button (only when there are assignments) */}
                                            {hasAssignments && (
                                                <div className="relative flex-shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => setCopyWeekId(hasCopySource ? null : week.id)}
                                                        title="Copiar asignación a otras semanas"
                                                        className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-lg border transition-colors ${
                                                            hasCopySource
                                                                ? 'bg-indigo-100 border-indigo-300 text-indigo-700'
                                                                : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50 hover:border-gray-300'
                                                        }`}
                                                    >
                                                        <Copy className="w-3 h-3" />
                                                        Copiar
                                                    </button>
                                                    {hasCopySource && (
                                                        <CopyWeekPopover
                                                            sourceWeekId={week.id}
                                                            weeks={campWeeks}
                                                            onCopy={handleCopyWeek}
                                                            onClose={() => setCopyWeekId(null)}
                                                            loading={copyLoading}
                                                        />
                                                    )}
                                                </div>
                                            )}

                                            {isLoading && (
                                                <Loader2 className="w-4 h-4 text-indigo-400 animate-spin flex-shrink-0" />
                                            )}
                                        </div>

                                        {/* Assignment rows */}
                                        <div className="px-4 pb-3 space-y-2">
                                            {weekAssignments.map(assignment => (
                                                <div
                                                    key={assignment.id}
                                                    className="flex items-center gap-2 flex-wrap"
                                                >
                                                    {/* Group dropdown */}
                                                    <GroupDropdown
                                                        groups={campGroups}
                                                        currentGroupId={assignment.group_id}
                                                        disabled={isLoading}
                                                        onSelect={newGroupId => {
                                                            if (newGroupId !== assignment.group_id) {
                                                                handleChangeGroup(assignment.id, newGroupId, week.id);
                                                            }
                                                        }}
                                                    />

                                                    {/* Lead toggle */}
                                                    <button
                                                        type="button"
                                                        disabled={isLoading}
                                                        onClick={() => handleToggleLead(assignment)}
                                                        title={assignment.is_lead ? 'Quitar responsable' : 'Marcar como responsable'}
                                                        className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-lg border transition-colors ${
                                                            assignment.is_lead
                                                                ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                                                                : 'bg-white border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-600'
                                                        }`}
                                                    >
                                                        <Star className={`w-3 h-3 ${assignment.is_lead ? 'fill-amber-400 text-amber-400' : ''}`} />
                                                        {assignment.is_lead ? 'Responsable' : 'Lead'}
                                                    </button>

                                                    {/* Remove */}
                                                    <button
                                                        type="button"
                                                        disabled={isLoading}
                                                        onClick={() => handleRemove(assignment.id, week.id)}
                                                        title="Quitar asignación"
                                                        className="ml-auto inline-flex items-center gap-1 text-xs px-2 py-1 rounded-lg border border-transparent text-gray-400 hover:bg-red-50 hover:border-red-200 hover:text-red-600 transition-colors"
                                                    >
                                                        <X className="w-3.5 h-3.5" />
                                                        Quitar
                                                    </button>
                                                </div>
                                            ))}

                                            {/* Add assignment button */}
                                            {!isLoading && campGroups.length > 0 && (
                                                <div className="flex items-center gap-2 mt-1">
                                                    <span className="text-xs text-gray-400">
                                                        {weekAssignments.length === 0 ? 'Sin asignación —' : '+'}
                                                    </span>
                                                    <GroupDropdown
                                                        groups={campGroups.filter(g =>
                                                            !weekAssignments.some(a => a.group_id === g.id)
                                                        )}
                                                        placeholder="Asignar grupo..."
                                                        disabled={isLoading || campGroups.every(g => weekAssignments.some(a => a.group_id === g.id))}
                                                        onSelect={groupId => handleAssign(week.id, groupId)}
                                                    />
                                                    {weekAssignments.length === 0 && campGroups.every(g => weekAssignments.some(a => a.group_id === g.id)) && (
                                                        <span className="text-xs text-gray-400">Todos los grupos asignados</span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

/** Standalone page (with camp selector) */
export function StaffPlannerPage() {
    return (
        <div className="space-y-4 animate-fadeIn">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">Planificación de Personal</h1>
                <p className="text-gray-500 text-sm mt-0.5">Asigna y edita monitores por centro, grupo y semana</p>
            </div>
            <StaffPlanner />
        </div>
    );
}
