import { useState, useMemo } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { getAge, findGroupForChild } from '../../utils/ageUtils';
import {
    X,
    Building2,
    Loader2,
    AlertCircle,
    CheckCircle,
    Users,
    Info
} from 'lucide-react';
import type { Child } from '../../types';

interface EnrollChildModalProps {
    child: Child;
    organizationId: string;
    existingCampIds: string[];
    onClose: () => void;
}

export function EnrollChildModal({ child, organizationId, existingCampIds, onClose }: EnrollChildModalProps) {
    const { camps, groups, addEnrollment } = useDataStore();
    const [selectedCampId, setSelectedCampId] = useState('');
    const [selectedGroupId, setSelectedGroupId] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const availableCamps = camps.filter(
        c => c.is_active && !existingCampIds.includes(c.id)
    );

    // Groups for the selected camp
    const campGroups = useMemo(
        () => groups.filter(g => g.camp_id === selectedCampId),
        [groups, selectedCampId]
    );

    // Auto-suggested group based on child's age
    const suggestedGroup = useMemo(
        () => campGroups.length > 0 ? findGroupForChild(child, campGroups) : null,
        [child, campGroups]
    );

    const handleCampChange = (campId: string) => {
        setSelectedCampId(campId);
        // Will recalculate suggestedGroup via useMemo — pre-select it
        const campGroupList = groups.filter(g => g.camp_id === campId);
        const auto = campGroupList.length > 0 ? findGroupForChild(child, campGroupList) : null;
        setSelectedGroupId(auto?.id ?? '');
    };

    const handleEnroll = async () => {
        if (!selectedCampId) {
            setError('Selecciona un centro.');
            return;
        }

        setError('');
        setIsSaving(true);

        try {
            const { data, error: insertError } = await supabase
                .from('enrollments')
                .insert({
                    organization_id: organizationId,
                    child_id: child.id,
                    camp_id: selectedCampId,
                    group_id: selectedGroupId || null,
                    status: 'confirmed',
                    enrolled_at: new Date().toISOString(),
                    total_price: 0,
                    amount_paid: 0,
                    amount_pending: 0,
                })
                .select()
                .single();

            if (insertError) throw new Error(insertError.message);

            addEnrollment(data);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error inscribiendo');
        } finally {
            setIsSaving(false);
        }
    };

    const childAge = child.birth_date ? getAge(child.birth_date) : null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div
                className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 animate-fadeIn"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <Building2 className="w-5 h-5 text-blue-600" />
                        Inscribir en Centro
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

                {availableCamps.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                        <CheckCircle className="w-12 h-12 mx-auto mb-2 text-green-300" />
                        <p>Este niño ya está inscrito en todos los centros activos.</p>
                    </div>
                ) : (
                    <div className="space-y-5">
                        {/* Camp selector */}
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
                                {availableCamps.map((camp) => (
                                    <option key={camp.id} value={camp.id}>
                                        {camp.name}
                                        {camp.location ? ` (${camp.location})` : ''}
                                        {camp.start_date && camp.end_date
                                            ? ` · ${new Date(camp.start_date).toLocaleDateString('es-ES')} - ${new Date(camp.end_date).toLocaleDateString('es-ES')}`
                                            : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Group assignment — shown once a camp is selected */}
                        {selectedCampId && (
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                                    <Users className="w-4 h-4" />
                                    Grupo
                                </label>

                                {campGroups.length === 0 ? (
                                    <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                                        <Info className="w-4 h-4 flex-shrink-0" />
                                        Este centro no tiene grupos configurados. Puedes añadirlos desde la ficha del centro.
                                    </div>
                                ) : (
                                    <>
                                        {/* Auto-suggestion banner */}
                                        {suggestedGroup && childAge != null && (
                                            <div className="flex items-center gap-2 mb-2 p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
                                                <CheckCircle className="w-3.5 h-3.5 flex-shrink-0 text-blue-500" />
                                                Grupo asignado automáticamente por edad ({childAge} años → {suggestedGroup.name})
                                            </div>
                                        )}
                                        {!suggestedGroup && childAge != null && (
                                            <div className="flex items-center gap-2 mb-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
                                                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                                No hay grupo configurado para {childAge} años. Asigna manualmente.
                                            </div>
                                        )}

                                        <select
                                            value={selectedGroupId}
                                            onChange={(e) => setSelectedGroupId(e.target.value)}
                                            className="input"
                                        >
                                            <option value="">Sin grupo asignado</option>
                                            {campGroups.map((g) => (
                                                <option key={g.id} value={g.id}>
                                                    {g.name}
                                                    {g.age_min != null && g.age_max != null
                                                        ? ` (${g.age_min}–${g.age_max} años)`
                                                        : ''}
                                                    {g.max_capacity
                                                        ? ` · ${g.current_enrollment}/${g.max_capacity}`
                                                        : ''}
                                                </option>
                                            ))}
                                        </select>
                                    </>
                                )}
                            </div>
                        )}

                        <div className="flex justify-end gap-3 pt-1">
                            <button
                                onClick={onClose}
                                className="btn-secondary"
                                disabled={isSaving}
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleEnroll}
                                disabled={isSaving || !selectedCampId}
                                className="btn-primary inline-flex items-center gap-2"
                            >
                                {isSaving ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <CheckCircle className="w-4 h-4" />
                                )}
                                {isSaving ? 'Inscribiendo...' : 'Confirmar Inscripción'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
