import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Save,
    ArrowLeft,
    Tent,
    MapPin,
    Users,
    Info,
    CheckCircle,
    AlertCircle,
    Loader2,
    Calendar,
    Wand2,
} from 'lucide-react';

// Format a Date using local calendar values (avoids UTC offset shifting the day)
function localDateStr(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// Generate 3 default groups splitting the age range into thirds
function generateGroups(campId: string, ageMin: number, ageMax: number) {
    const range = ageMax - ageMin;
    const third = range / 3;
    const mid1 = Math.round(ageMin + third);
    const mid2 = Math.round(ageMin + third * 2);
    return [
        { camp_id: campId, name: 'Petits',  color: '#4ade80', age_min: ageMin, age_max: mid1 - 1 },
        { camp_id: campId, name: 'Mitjans', color: '#60a5fa', age_min: mid1,   age_max: mid2 - 1 },
        { camp_id: campId, name: 'Grans',   color: '#f97316', age_min: mid2,   age_max: ageMax   },
    ];
}

// Generate Mon–Fri weeks between two dates
function generateWeeks(campId: string, startDate: string, endDate: string) {
    const weeks = [];
    // Parse as local midnight to avoid timezone shifts
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    let current = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);

    // Advance to the nearest Monday on or after start_date
    const dow = current.getDay(); // 0=Sun, 1=Mon … 6=Sat
    if (dow !== 1) {
        const daysToMonday = dow === 0 ? 1 : 8 - dow;
        current.setDate(current.getDate() + daysToMonday);
    }

    let weekNumber = 1;
    while (current <= end) {
        const monday = new Date(current);
        const friday = new Date(current);
        friday.setDate(friday.getDate() + 4); // Mon + 4 = Fri

        const weekStart = localDateStr(monday);
        const weekEnd = friday > end ? endDate : localDateStr(friday);

        weeks.push({
            camp_id: campId,
            week_number: weekNumber,
            name: `Semana ${weekNumber}`,
            start_date: weekStart,
            end_date: weekEnd,
            has_vivac: false,
        });

        weekNumber++;
        current.setDate(current.getDate() + 7); // next Monday
    }
    return weeks;
}

// Ensure a season exists for the current year, returns its id
async function ensureDefaultSeason(organizationId: string): Promise<string> {
    const currentYear = new Date().getFullYear();

    const { data: existing } = await supabase
        .from('seasons')
        .select('id')
        .eq('organization_id', organizationId)
        .eq('year', currentYear)
        .limit(1)
        .maybeSingle();

    if (existing) return existing.id;

    const { data: created, error } = await supabase
        .from('seasons')
        .insert({
            organization_id: organizationId,
            name: `Temporada ${currentYear}`,
            year: currentYear,
            start_date: `${currentYear}-06-01`,
            end_date: `${currentYear}-09-30`,
            status: 'active',
        })
        .select('id')
        .single();

    if (error || !created) throw new Error('Error creando la temporada: ' + (error?.message || 'desconocido'));
    return created.id;
}

export function CampEditorPage() {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const { user, sessionReady } = useAuth();
    const { camps, addCamp, updateCamp, addWeek, addGroup } = useDataStore();

    const isNew = !id || id === 'new';
    const [autoWeeks, setAutoWeeks] = useState(true);
    const [autoGroups, setAutoGroups] = useState(true);

    // Load from store cache immediately (no loading spinner needed)
    const cachedCamp = !isNew && id ? camps.find(c => c.id === id) : null;

    const [formData, setFormData] = useState(() => {
        if (cachedCamp) {
            return {
                name: cachedCamp.name,
                description: cachedCamp.description || '',
                location: cachedCamp.location || '',
                capacity: cachedCamp.capacity || 100,
                age_min: cachedCamp.age_min,
                age_max: cachedCamp.age_max,
                start_date: cachedCamp.start_date || '',
                end_date: cachedCamp.end_date || '',
                is_active: cachedCamp.is_active,
                is_published: cachedCamp.is_published,
            };
        }
        return {
            name: '',
            description: '',
            location: '',
            capacity: 100,
            age_min: 3,
            age_max: 12,
            start_date: '',
            end_date: '',
            is_active: true,
            is_published: false,
        };
    });

    const [isSaving, setIsSaving] = useState(false);
    // Only show loading if editing and no cached data
    const [isLoading, setIsLoading] = useState(!isNew && !cachedCamp);
    const [error, setError] = useState('');

    // Background refresh from Supabase when editing
    useEffect(() => {
        if (isNew || !id || !sessionReady) return;

        let cancelled = false;

        supabase
            .from('camps')
            .select('*')
            .eq('id', id)
            .single()
            .then(({ data, error: fetchError }) => {
                if (cancelled) return;

                if (!fetchError && data) {
                    setFormData({
                        name: data.name,
                        description: data.description || '',
                        location: data.location || '',
                        capacity: data.capacity || 100,
                        age_min: data.age_min ?? 3,
                        age_max: data.age_max ?? 12,
                        start_date: data.start_date || '',
                        end_date: data.end_date || '',
                        is_active: data.is_active ?? true,
                        is_published: data.is_published ?? false,
                    });
                } else if (!cachedCamp) {
                    // No cache and Supabase failed → go back
                    navigate('/admin/camps');
                }

                setIsLoading(false);
            });

        return () => { cancelled = true; };
    }, [id, isNew, sessionReady]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!user?.organization_id) {
            setError('Tu usuario no tiene una organización asignada. Contacta al administrador.');
            return;
        }

        setIsSaving(true);

        try {
            const seasonId = await ensureDefaultSeason(user.organization_id);

            if (isNew) {
                const { data, error: insertError } = await supabase
                    .from('camps')
                    .insert({
                        season_id: seasonId,
                        name: formData.name,
                        description: formData.description || null,
                        location: formData.location || null,
                        capacity: formData.capacity,
                        age_min: formData.age_min,
                        age_max: formData.age_max,
                        start_date: formData.start_date || null,
                        end_date: formData.end_date || null,
                        is_active: formData.is_active,
                        is_published: formData.is_published,
                    })
                    .select()
                    .single();

                if (insertError) throw new Error(insertError.message);

                // Update local cache
                addCamp({
                    ...data,
                    current_enrollment: data.current_enrollment ?? 0,
                });

                // Auto-generate weeks if enabled and dates are set
                if (autoWeeks && formData.start_date && formData.end_date) {
                    const weekPayloads = generateWeeks(data.id, formData.start_date, formData.end_date);
                    if (weekPayloads.length > 0) {
                        const { data: createdWeeks, error: weekError } = await supabase
                            .from('weeks')
                            .insert(weekPayloads)
                            .select();
                        if (weekError) throw new Error('Centro creado, pero error generando semanas: ' + weekError.message);
                        (createdWeeks ?? []).forEach(w => addWeek(w));
                    }
                }

                // Auto-generate 3 groups if enabled
                if (autoGroups && formData.age_min != null && formData.age_max != null && formData.age_max > formData.age_min) {
                    const groupPayloads = generateGroups(data.id, formData.age_min, formData.age_max);
                    const { data: createdGroups, error: groupError } = await supabase
                        .from('groups')
                        .insert(groupPayloads)
                        .select();
                    if (groupError) throw new Error('Centro creado, pero error generando grupos: ' + groupError.message);
                    (createdGroups ?? []).forEach(g => addGroup(g));
                }
            } else if (id) {
                const { error: updateError } = await supabase
                    .from('camps')
                    .update({
                        name: formData.name,
                        description: formData.description || null,
                        location: formData.location || null,
                        capacity: formData.capacity,
                        age_min: formData.age_min,
                        age_max: formData.age_max,
                        start_date: formData.start_date || null,
                        end_date: formData.end_date || null,
                        is_active: formData.is_active,
                        is_published: formData.is_published,
                    })
                    .eq('id', id);

                if (updateError) throw new Error(updateError.message);

                updateCamp(id, formData);
            }

            navigate('/admin/camps');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error guardando la sede');
        } finally {
            setIsSaving(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;

        setFormData(prev => ({
            ...prev,
            [name]: type === 'number' ? Number(value) :
                type === 'checkbox' ? (e.target as HTMLInputElement).checked :
                    value
        }));
    };

    const handleCheckboxChange = (name: string, checked: boolean) => {
        setFormData(prev => ({ ...prev, [name]: checked }));
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/admin/camps')}
                    className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">
                        {isNew ? t('camps.new') : t('camps.edit')}
                    </h1>
                    <p className="text-gray-500">
                        {isNew ? 'Registra un nuevo centro' : `Editando: ${formData.name}`}
                    </p>
                </div>
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-700">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Basic Info */}
                    <div className="card space-y-4 md:col-span-2">
                        <h2 className="text-lg font-semibold flex items-center gap-2">
                            <Tent className="w-5 h-5 text-blue-600" />
                            Información Básica
                        </h2>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <label className="label">Nombre de la Sede</label>
                                <input
                                    type="text"
                                    name="name"
                                    value={formData.name}
                                    onChange={handleChange}
                                    required
                                    className="input"
                                    placeholder="Ej: Casal de Verano 2024"
                                />
                            </div>

                            <div className="md:col-span-2">
                                <label className="label">Descripción</label>
                                <textarea
                                    name="description"
                                    value={formData.description || ''}
                                    onChange={handleChange}
                                    className="input h-24 resize-none"
                                    placeholder="Descripción breve del casal..."
                                />
                            </div>
                        </div>
                    </div>

                    {/* Location & Dates */}
                    <div className="card space-y-4">
                        <h2 className="text-lg font-semibold flex items-center gap-2">
                            <MapPin className="w-5 h-5 text-green-600" />
                            Ubicación y Fechas
                        </h2>

                        <div className="space-y-4">
                            <div>
                                <label className="label">Dirección / Ubicación</label>
                                <input
                                    type="text"
                                    name="location"
                                    value={formData.location || ''}
                                    onChange={handleChange}
                                    className="input"
                                    placeholder="Ej: Escuela Sant Jordi"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="label">Fecha Inicio</label>
                                    <input
                                        type="date"
                                        name="start_date"
                                        value={formData.start_date || ''}
                                        onChange={handleChange}
                                        className="input"
                                    />
                                </div>
                                <div>
                                    <label className="label">Fecha Fin</label>
                                    <input
                                        type="date"
                                        name="end_date"
                                        value={formData.end_date || ''}
                                        onChange={handleChange}
                                        className="input"
                                    />
                                </div>
                            </div>

                            {/* Auto-generation toggles — only shown when creating */}
                            {isNew && (
                                <div className="space-y-2">
                                    {[
                                        {
                                            active: autoWeeks,
                                            toggle: () => setAutoWeeks(v => !v),
                                            labelOn: 'Semanas automáticas',
                                            labelOff: 'Semanas manuales',
                                            descOn: 'Se generarán semanas de lun–vie a partir de las fechas',
                                            descOff: 'Añade las semanas manualmente desde el detalle del centro',
                                        },
                                        {
                                            active: autoGroups,
                                            toggle: () => setAutoGroups(v => !v),
                                            labelOn: 'Grupos automáticos',
                                            labelOff: 'Grupos manuales',
                                            descOn: 'Se crearán Petits, Mitjans i Grans dividiendo el rango de edad',
                                            descOff: 'Añade los grupos manualmente desde el detalle del centro',
                                        },
                                    ].map((item, i) => (
                                        <div
                                            key={i}
                                            onClick={item.toggle}
                                            className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                                                item.active ? 'bg-indigo-50 border-indigo-200' : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
                                            }`}
                                        >
                                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${item.active ? 'bg-indigo-100' : 'bg-gray-200'}`}>
                                                {item.active
                                                    ? <Wand2 className="w-5 h-5 text-indigo-600" />
                                                    : <Calendar className="w-5 h-5 text-gray-500" />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className={`text-sm font-medium ${item.active ? 'text-indigo-900' : 'text-gray-700'}`}>
                                                    {item.active ? item.labelOn : item.labelOff}
                                                </p>
                                                <p className={`text-xs mt-0.5 ${item.active ? 'text-indigo-600' : 'text-gray-500'}`}>
                                                    {item.active ? item.descOn : item.descOff}
                                                </p>
                                            </div>
                                            <div className={`w-10 h-6 rounded-full transition-colors flex-shrink-0 relative ${item.active ? 'bg-indigo-500' : 'bg-gray-300'}`}>
                                                <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${item.active ? 'left-5' : 'left-1'}`} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Capacity & Ages */}
                    <div className="card space-y-4">
                        <h2 className="text-lg font-semibold flex items-center gap-2">
                            <Users className="w-5 h-5 text-purple-600" />
                            Capacidad y Edades
                        </h2>

                        <div className="space-y-4">
                            <div>
                                <label className="label">Capacidad Máxima</label>
                                <input
                                    type="number"
                                    name="capacity"
                                    value={formData.capacity}
                                    onChange={handleChange}
                                    className="input"
                                    min="0"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="label">Edad Mínima</label>
                                    <input
                                        type="number"
                                        name="age_min"
                                        value={formData.age_min}
                                        onChange={handleChange}
                                        className="input"
                                        min="0"
                                    />
                                </div>
                                <div>
                                    <label className="label">Edad Máxima</label>
                                    <input
                                        type="number"
                                        name="age_max"
                                        value={formData.age_max}
                                        onChange={handleChange}
                                        className="input"
                                        min="0"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Settings */}
                    <div className="card space-y-4 md:col-span-2">
                        <h2 className="text-lg font-semibold flex items-center gap-2">
                            <Info className="w-5 h-5 text-amber-600" />
                            Configuración y Estado
                        </h2>

                        <div className="flex flex-col sm:flex-row gap-6">
                            <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50 flex-1">
                                <div className={`w-5 h-5 rounded border flex items-center justify-center ${formData.is_active ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`}>
                                    {formData.is_active && <CheckCircle className="w-4 h-4 text-white" />}
                                </div>
                                <input
                                    type="checkbox"
                                    name="is_active"
                                    checked={formData.is_active}
                                    onChange={(e) => handleCheckboxChange('is_active', e.target.checked)}
                                    className="hidden"
                                />
                                <div>
                                    <p className="font-medium text-gray-900">Activo</p>
                                    <p className="text-sm text-gray-500">Visible en el panel de administración</p>
                                </div>
                            </label>

                            <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50 flex-1">
                                <div className={`w-5 h-5 rounded border flex items-center justify-center ${formData.is_published ? 'bg-green-600 border-green-600' : 'border-gray-300'}`}>
                                    {formData.is_published && <CheckCircle className="w-4 h-4 text-white" />}
                                </div>
                                <input
                                    type="checkbox"
                                    name="is_published"
                                    checked={formData.is_published}
                                    onChange={(e) => handleCheckboxChange('is_published', e.target.checked)}
                                    className="hidden"
                                />
                                <div>
                                    <p className="font-medium text-gray-900">Publicado</p>
                                    <p className="text-sm text-gray-500">Visible para inscripciones web</p>
                                </div>
                            </label>
                        </div>
                    </div>
                </div>

                <div className="flex justify-end gap-4 pt-4">
                    <button
                        type="button"
                        onClick={() => navigate('/admin/camps')}
                        className="btn-secondary"
                        disabled={isSaving}
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="submit"
                        className="btn-primary inline-flex items-center gap-2"
                        disabled={isSaving}
                    >
                        {isSaving ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                            <Save className="w-5 h-5" />
                        )}
                        {isSaving ? t('common.saving') : isNew ? t('camps.create_btn_label') : t('camps.save_changes_btn')}
                    </button>
                </div>
            </form>
        </div>
    );
}
