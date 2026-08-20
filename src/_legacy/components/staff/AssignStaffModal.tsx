import { useState, useMemo } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { sendPush } from '../../lib/pushUtils';
import type { StaffAssignment } from '../../types';
import {
    X,
    Building2,
    Loader2,
    AlertCircle,
    CheckCircle
} from 'lucide-react';

interface AssignStaffModalProps {
    staffId: string;
    onClose: () => void;
}

export function AssignStaffModal({ staffId, onClose }: AssignStaffModalProps) {
    const { camps, groups, weeks, staff, staffAssignments, addStaffAssignment } = useDataStore();

    const [selectedCampId, setSelectedCampId] = useState('');
    const [selectedGroupId, setSelectedGroupId] = useState('');
    const [selectedWeekIds, setSelectedWeekIds] = useState<string[]>([]);
    const [role, setRole] = useState('');
    const [isLead, setIsLead] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    // Groups and weeks filtered by selected camp
    const campGroups = useMemo(
        () => groups.filter(g => g.camp_id === selectedCampId),
        [groups, selectedCampId]
    );
    const campWeeks = useMemo(
        () => weeks.filter(w => w.camp_id === selectedCampId),
        [weeks, selectedCampId]
    );

    // Week IDs where this staff member is already assigned to the selected group
    const assignedWeekIds = useMemo(
        () =>
            staffAssignments
                .filter(a => a.staff_id === staffId && a.group_id === selectedGroupId)
                .map(a => a.week_id),
        [staffAssignments, staffId, selectedGroupId]
    );

    const availableCamps = camps.filter(c => c.is_active);

    const handleCampChange = (campId: string) => {
        setSelectedCampId(campId);
        setSelectedGroupId('');
        setSelectedWeekIds([]);
    };

    const handleGroupChange = (groupId: string) => {
        setSelectedGroupId(groupId);
        setSelectedWeekIds([]);
    };

    const toggleWeek = (weekId: string) => {
        setSelectedWeekIds(prev =>
            prev.includes(weekId) ? prev.filter(id => id !== weekId) : [...prev, weekId]
        );
    };

    const handleAssign = async () => {
        if (!selectedGroupId) {
            setError('Selecciona un grupo.');
            return;
        }
        if (selectedWeekIds.length === 0) {
            setError('Selecciona al menos una semana.');
            return;
        }

        setError('');
        setIsSaving(true);

        try {
            const rows = selectedWeekIds.map(weekId => ({
                staff_id: staffId,
                group_id: selectedGroupId,
                week_id: weekId,
                role: role.trim() || null,
                is_lead: isLead,
            }));

            const { data, error: insertError } = await supabase
                .from('staff_assignments')
                .insert(rows)
                .select();

            if (insertError) throw new Error(insertError.message);

            (data as StaffAssignment[]).forEach(a => addStaffAssignment(a));

            // Push: notify the assigned staff member
            const staffMember = staff.find(s => s.id === staffId);
            if (staffMember?.user_id) {
                const camp = camps.find(c => c.id === selectedCampId);
                const group = campGroups.find(g => g.id === selectedGroupId);
                const weekLabel = selectedWeekIds.length === 1
                    ? (campWeeks.find(w => w.id === selectedWeekIds[0])?.name ?? 'una semana')
                    : `${selectedWeekIds.length} semanas`;
                sendPush({
                    organization_id: staffMember.organization_id,
                    target: { type: 'user', user_id: staffMember.user_id },
                    title: 'Nueva asignación',
                    body: `Has sido asignado/a a ${camp?.name ?? 'un centro'} · ${group?.name ?? 'un grupo'} (${weekLabel})`,
                    action_url: '/',
                    tag: 'assignment',
                });
            }

            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al asignar');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div
                className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 animate-fadeIn"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <Building2 className="w-5 h-5 text-blue-600" />
                        Asignar a Centro
                    </h2>
                    <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{error}</span>
                    </div>
                )}

                <div className="space-y-4">
                    {/* Step 1: Camp */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Centro
                        </label>
                        <select
                            value={selectedCampId}
                            onChange={(e) => handleCampChange(e.target.value)}
                            className="input"
                        >
                            <option value="">-- Seleccionar centro --</option>
                            {availableCamps.map(camp => (
                                <option key={camp.id} value={camp.id}>
                                    {camp.name}{camp.location ? ` (${camp.location})` : ''}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Step 2: Group */}
                    {selectedCampId && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Grupo
                            </label>
                            {campGroups.length === 0 ? (
                                <p className="text-sm text-gray-500 italic">Este centro no tiene grupos configurados.</p>
                            ) : (
                                <select
                                    value={selectedGroupId}
                                    onChange={(e) => handleGroupChange(e.target.value)}
                                    className="input"
                                >
                                    <option value="">-- Seleccionar grupo --</option>
                                    {campGroups.map(group => (
                                        <option key={group.id} value={group.id}>
                                            {group.name}{group.age_range ? ` · ${group.age_range}` : ''}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                    )}

                    {/* Step 3: Weeks */}
                    {selectedGroupId && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                Semanas
                            </label>
                            {campWeeks.length === 0 ? (
                                <p className="text-sm text-gray-500 italic">Este centro no tiene semanas configuradas.</p>
                            ) : (
                                <div className="space-y-2 max-h-48 overflow-y-auto">
                                    {campWeeks.map(week => {
                                        const alreadyAssigned = assignedWeekIds.includes(week.id);
                                        const selected = selectedWeekIds.includes(week.id);
                                        return (
                                            <label
                                                key={week.id}
                                                className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                                                    alreadyAssigned
                                                        ? 'border-gray-200 bg-gray-50 opacity-50 cursor-not-allowed'
                                                        : selected
                                                        ? 'border-blue-500 bg-blue-50'
                                                        : 'border-gray-200 hover:bg-gray-50'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={selected}
                                                    disabled={alreadyAssigned}
                                                    onChange={() => !alreadyAssigned && toggleWeek(week.id)}
                                                    className="accent-blue-600"
                                                />
                                                <span className="flex-1 text-sm">
                                                    <span className="font-medium">{week.name || `Semana ${week.week_number}`}</span>
                                                    <span className="text-gray-500 ml-2">
                                                        {new Date(week.start_date).toLocaleDateString('es-ES')} – {new Date(week.end_date).toLocaleDateString('es-ES')}
                                                    </span>
                                                </span>
                                                {alreadyAssigned && (
                                                    <span className="text-xs text-gray-400">Ya asignado</span>
                                                )}
                                            </label>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Optional: Role + Lead */}
                    {selectedGroupId && selectedWeekIds.length > 0 && (
                        <div className="space-y-3 pt-2 border-t border-gray-100">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    Rol en el grupo <span className="text-gray-400">(opcional)</span>
                                </label>
                                <input
                                    type="text"
                                    value={role}
                                    onChange={(e) => setRole(e.target.value)}
                                    className="input"
                                    placeholder="Ej: Monitor, Coordinador de grupo..."
                                />
                            </div>
                            <label className="flex items-center gap-3 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={isLead}
                                    onChange={(e) => setIsLead(e.target.checked)}
                                    className="accent-blue-600 w-4 h-4"
                                />
                                <span className="text-sm font-medium text-gray-700">Responsable principal del grupo</span>
                            </label>
                        </div>
                    )}
                </div>

                <div className="flex justify-end gap-3 mt-6">
                    <button onClick={onClose} className="btn-secondary" disabled={isSaving}>
                        Cancelar
                    </button>
                    <button
                        onClick={handleAssign}
                        disabled={isSaving || !selectedGroupId || selectedWeekIds.length === 0}
                        className="btn-primary inline-flex items-center gap-2"
                    >
                        {isSaving ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <CheckCircle className="w-4 h-4" />
                        )}
                        {isSaving ? 'Asignando...' : `Asignar${selectedWeekIds.length > 1 ? ` (${selectedWeekIds.length} semanas)` : ''}`}
                    </button>
                </div>
            </div>
        </div>
    );
}
