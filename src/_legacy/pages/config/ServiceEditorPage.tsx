import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Save,
    ArrowLeft,
    Coffee,
    Clock,
    Euro,
    Info,
    CheckCircle,
    AlertCircle,
    Loader2
} from 'lucide-react';

export function ServiceEditorPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { services, addService, updateService } = useDataStore();

    const isNew = !id || id === 'new';

    const cachedService = !isNew && id ? services.find(s => s.id === id) : null;

    const [formData, setFormData] = useState(() => {
        if (cachedService) {
            return {
                name: cachedService.name,
                code: cachedService.code,
                description: cachedService.description || '',
                time_start: cachedService.time_start || '',
                time_end: cachedService.time_end || '',
                price_per_day: cachedService.price_per_day,
                requires_count: cachedService.requires_count,
                is_active: cachedService.is_active,
            };
        }
        return {
            name: '',
            code: '',
            description: '',
            time_start: '',
            time_end: '',
            price_per_day: 0,
            requires_count: false,
            is_active: true,
        };
    });

    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    // If editing and service not found in cache, go back
    useEffect(() => {
        if (!isNew && id && !cachedService) {
            navigate('/admin/config/services');
        }
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!user?.organization_id) {
            setError('Tu usuario no tiene una organización asignada.');
            return;
        }

        setIsSaving(true);

        try {
            const payload = {
                organization_id: user.organization_id,
                name: formData.name.trim(),
                code: formData.code.trim().toUpperCase(),
                description: formData.description.trim() || undefined,
                time_start: formData.time_start || undefined,
                time_end: formData.time_end || undefined,
                price_per_day: formData.price_per_day,
                requires_count: formData.requires_count,
                is_active: formData.is_active,
            };

            if (isNew) {
                const { data, error: insertError } = await supabase
                    .from('services')
                    .insert(payload)
                    .select()
                    .single();

                if (insertError) throw new Error(insertError.message);
                addService(data);
            } else if (id) {
                const { error: updateError } = await supabase
                    .from('services')
                    .update(payload)
                    .eq('id', id);

                if (updateError) throw new Error(updateError.message);
                updateService(id, payload);
            }

            navigate('/admin/config/services');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error guardando el servicio');
        } finally {
            setIsSaving(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;

        let val: string | number | boolean = value;
        if (type === 'number') val = parseFloat(value) || 0;
        else if (type === 'checkbox') val = (e.target as HTMLInputElement).checked;

        setFormData(prev => ({ ...prev, [name]: val }));
    };

    return (
        <div className="max-w-3xl mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/admin/config/services')}
                    className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">
                        {isNew ? 'Nuevo Servicio' : 'Editar Servicio'}
                    </h1>
                    <p className="text-gray-500">
                        {isNew ? 'Registra un nuevo servicio complementario' : `Editando: ${formData.name}`}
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
                <div className="card space-y-6">
                    {/* Basic Info */}
                    <div className="space-y-4">
                        <h2 className="text-lg font-semibold flex items-center gap-2 border-b pb-2">
                            <Coffee className="w-5 h-5 text-indigo-600" />
                            Información Básica
                        </h2>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <label className="label">Nombre del Servicio</label>
                                <input
                                    type="text"
                                    name="name"
                                    value={formData.name}
                                    onChange={handleChange}
                                    required
                                    className="input"
                                    placeholder="Ej: Servicio de Comedor"
                                />
                            </div>

                            <div>
                                <label className="label">Código Interno</label>
                                <input
                                    type="text"
                                    name="code"
                                    value={formData.code}
                                    onChange={handleChange}
                                    required
                                    className="input font-mono uppercase"
                                    placeholder="MENJADOR"
                                />
                                <p className="text-xs text-gray-500 mt-1">Identificador único (sin espacios)</p>
                            </div>

                            <div>
                                <label className="label">Precio por Día (€)</label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        name="price_per_day"
                                        value={formData.price_per_day}
                                        onChange={handleChange}
                                        className="input pl-8"
                                        step="0.01"
                                        min="0"
                                    />
                                    <Euro className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                </div>
                            </div>

                            <div className="md:col-span-2">
                                <label className="label">Descripción</label>
                                <textarea
                                    name="description"
                                    value={formData.description}
                                    onChange={handleChange}
                                    className="input h-20 resize-none"
                                    placeholder="Descripción corta del servicio..."
                                />
                            </div>
                        </div>
                    </div>

                    {/* Schedule */}
                    <div className="space-y-4">
                        <h2 className="text-lg font-semibold flex items-center gap-2 border-b pb-2">
                            <Clock className="w-5 h-5 text-indigo-600" />
                            Horarios
                        </h2>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="label">Hora Inicio</label>
                                <input
                                    type="time"
                                    name="time_start"
                                    value={formData.time_start}
                                    onChange={handleChange}
                                    className="input"
                                />
                            </div>
                            <div>
                                <label className="label">Hora Fin</label>
                                <input
                                    type="time"
                                    name="time_end"
                                    value={formData.time_end}
                                    onChange={handleChange}
                                    className="input"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Settings */}
                    <div className="space-y-4">
                        <h2 className="text-lg font-semibold flex items-center gap-2 border-b pb-2">
                            <Info className="w-5 h-5 text-indigo-600" />
                            Configuración
                        </h2>

                        <div className="flex flex-col sm:flex-row gap-6">
                            <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50 flex-1">
                                <div className={`w-5 h-5 rounded border flex items-center justify-center ${formData.requires_count ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300'}`}>
                                    {formData.requires_count && <CheckCircle className="w-4 h-4 text-white" />}
                                </div>
                                <input
                                    type="checkbox"
                                    name="requires_count"
                                    checked={formData.requires_count}
                                    onChange={handleChange}
                                    className="hidden"
                                />
                                <div>
                                    <p className="font-medium text-gray-900">Requiere Recuento</p>
                                    <p className="text-sm text-gray-500">Útil para comedor (pasar lista)</p>
                                </div>
                            </label>

                            <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50 flex-1">
                                <div className={`w-5 h-5 rounded border flex items-center justify-center ${formData.is_active ? 'bg-green-600 border-green-600' : 'border-gray-300'}`}>
                                    {formData.is_active && <CheckCircle className="w-4 h-4 text-white" />}
                                </div>
                                <input
                                    type="checkbox"
                                    name="is_active"
                                    checked={formData.is_active}
                                    onChange={handleChange}
                                    className="hidden"
                                />
                                <div>
                                    <p className="font-medium text-gray-900">Activo</p>
                                    <p className="text-sm text-gray-500">Visible y seleccionable</p>
                                </div>
                            </label>
                        </div>
                    </div>
                </div>

                <div className="flex justify-end gap-4 pt-4">
                    <button
                        type="button"
                        onClick={() => navigate('/admin/config/services')}
                        className="btn-secondary"
                        disabled={isSaving}
                    >
                        Cancelar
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
                        {isSaving ? 'Guardando...' : isNew ? 'Crear Servicio' : 'Guardar Cambios'}
                    </button>
                </div>
            </form>
        </div>
    );
}
