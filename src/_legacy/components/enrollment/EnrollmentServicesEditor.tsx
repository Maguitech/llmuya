import { useState, useEffect } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Plus,
    Trash2,
    Loader2,
    Coffee,
    X,
    Check,
    AlertCircle,
} from 'lucide-react';
import type { EnrollmentService } from '../../types';

const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
// days stored as 1=Lunes ... 7=Domingo

interface Props {
    enrollmentId: string;
    campId: string;
}

interface NewServiceForm {
    week_id: string;
    service_id: string;
    days: number[];
    unit_price: string;
}

const EMPTY_FORM: NewServiceForm = {
    week_id: '',
    service_id: '',
    days: [1, 2, 3, 4, 5],
    unit_price: '',
};

export function EnrollmentServicesEditor({ enrollmentId, campId }: Props) {
    const { weeks, services } = useDataStore();

    const campWeeks = weeks.filter(w => w.camp_id === campId);
    const activeServices = services.filter(s => s.is_active);

    const [enrollmentServices, setEnrollmentServices] = useState<EnrollmentService[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<NewServiceForm>(EMPTY_FORM);
    const [isSaving, setIsSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [error, setError] = useState('');
    // Errores graves (BD, duplicados) se muestran en un modal con botón Aceptar
    const [errorModal, setErrorModal] = useState<{ title: string; message: string } | null>(null);

    useEffect(() => {
        setIsLoading(true);
        supabase
            .from('enrollment_services')
            .select('*')
            .eq('enrollment_id', enrollmentId)
            .then(({ data, error: err }) => {
                if (err) console.error('Error loading enrollment_services:', err.message);
                if (data) setEnrollmentServices(data as EnrollmentService[]);
                setIsLoading(false);
            });
    }, [enrollmentId]);

    const toggleDay = (day: number) => {
        setForm(f => ({
            ...f,
            days: f.days.includes(day) ? f.days.filter(d => d !== day) : [...f.days, day].sort(),
        }));
    };

    const handleAdd = async () => {
        setError('');
        if (!form.week_id || !form.service_id || form.days.length === 0) {
            setError('Selecciona semana, servicio y al menos un día.');
            return;
        }

        const service = services.find(s => s.id === form.service_id);

        // Comprobación previa: ¿ya tiene este servicio contratado en esa semana?
        const duplicate = enrollmentServices.find(
            es => es.week_id === form.week_id && es.service_id === form.service_id
        );
        if (duplicate) {
            setErrorModal({
                title: 'Servicio ya contratado',
                message: `Este niño ya tiene contratado "${service?.name ?? 'este servicio'}" en la ${getWeekName(form.week_id)}. Si quieres cambiar los días, elimina primero el servicio existente y vuelve a añadirlo.`,
            });
            return;
        }

        const unitPrice = parseFloat(form.unit_price) || service?.price_per_day || 0;
        const quantity = form.days.length;

        setIsSaving(true);
        const payload = {
            enrollment_id: enrollmentId,
            week_id: form.week_id,
            service_id: form.service_id,
            days: form.days,
            unit_price: unitPrice,
            quantity,
            total_price: unitPrice * quantity,
        };

        const { data, error: insertError } = await supabase
            .from('enrollment_services')
            .insert(payload)
            .select()
            .single();

        setIsSaving(false);

        if (insertError) {
            const isDuplicate = insertError.code === '23505' || insertError.message.toLowerCase().includes('duplicate');
            setErrorModal({
                title: isDuplicate ? 'Servicio ya contratado' : 'No se pudo guardar el servicio',
                message: isDuplicate
                    ? `Este niño ya tiene contratado "${service?.name ?? 'este servicio'}" en la ${getWeekName(form.week_id)}.`
                    : insertError.message,
            });
            return;
        }

        setEnrollmentServices(prev => [...prev, data as EnrollmentService]);
        setForm(EMPTY_FORM);
        setShowForm(false);
    };

    const handleDelete = async (id: string) => {
        setDeletingId(id);
        const { error: deleteError } = await supabase
            .from('enrollment_services')
            .delete()
            .eq('id', id);

        setDeletingId(null);

        if (deleteError) {
            setErrorModal({ title: 'No se pudo eliminar el servicio', message: deleteError.message });
            return;
        }

        setEnrollmentServices(prev => prev.filter(es => es.id !== id));
    };

    const getWeekLabel = (w: { week_number: number; name?: string; start_date: string; end_date: string }) =>
        w.name || `Semana ${w.week_number} (${new Date(w.start_date + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} – ${new Date(w.end_date + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })})`;

    const getWeekName = (weekId: string) => {
        const w = campWeeks.find(w => w.id === weekId);
        return w ? getWeekLabel(w) : 'Semana desconocida';
    };
    const getServiceName = (serviceId: string) => services.find(s => s.id === serviceId)?.name ?? 'Servicio desconocido';

    if (isLoading) {
        return (
            <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Cargando servicios...
            </div>
        );
    }

    return (
        <div className="mt-3 border-t border-gray-100 pt-3 space-y-3">
            <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-600">Servicios contratados</span>
                {!showForm && (
                    <button
                        onClick={() => { setShowForm(true); setError(''); setForm(EMPTY_FORM); }}
                        className="text-xs flex items-center gap-1 text-blue-600 hover:text-blue-700"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir servicio
                    </button>
                )}
            </div>

            {/* Current services list */}
            {enrollmentServices.length === 0 && !showForm ? (
                <p className="text-xs text-gray-400 italic">Sin servicios contratados.</p>
            ) : (
                <div className="space-y-1.5">
                    {enrollmentServices.map(es => (
                        <div key={es.id} className="flex items-center gap-2 text-sm bg-gray-50 rounded-lg px-3 py-2">
                            <Coffee className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                            <span className="text-gray-500 text-xs font-medium min-w-[80px]">{getWeekName(es.week_id)}</span>
                            <span className="text-gray-800 flex-1">{getServiceName(es.service_id)}</span>
                            <div className="flex gap-0.5">
                                {[1,2,3,4,5,6,7].map(d => (
                                    <span
                                        key={d}
                                        title={DAY_NAMES[d - 1]}
                                        className={`w-5 h-5 rounded text-[10px] font-medium flex items-center justify-center ${
                                            es.days?.includes(d)
                                                ? 'bg-blue-100 text-blue-700'
                                                : 'bg-gray-100 text-gray-300'
                                        }`}
                                    >
                                        {DAY_LABELS[d - 1]}
                                    </span>
                                ))}
                            </div>
                            <span className="text-xs text-gray-400 min-w-[50px] text-right">{es.total_price?.toFixed(2)} €</span>
                            <button
                                onClick={() => handleDelete(es.id)}
                                disabled={deletingId === es.id}
                                className="p-1 text-gray-300 hover:text-red-500 rounded transition-colors disabled:opacity-50"
                            >
                                {deletingId === es.id
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <Trash2 className="w-3.5 h-3.5" />
                                }
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {/* Add form */}
            {showForm && (
                <div className="border border-blue-100 bg-blue-50 rounded-lg p-3 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label className="block text-xs text-gray-500 mb-1">Semana</label>
                            <select
                                value={form.week_id}
                                onChange={e => setForm(f => ({ ...f, week_id: e.target.value }))}
                                className="input text-sm py-1.5"
                            >
                                <option value="">Seleccionar...</option>
                                {campWeeks.map(w => (
                                    <option key={w.id} value={w.id}>{getWeekLabel(w)}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs text-gray-500 mb-1">Servicio</label>
                            <select
                                value={form.service_id}
                                onChange={e => {
                                    const svc = services.find(s => s.id === e.target.value);
                                    setForm(f => ({
                                        ...f,
                                        service_id: e.target.value,
                                        unit_price: svc?.price_per_day?.toString() ?? '',
                                    }));
                                }}
                                className="input text-sm py-1.5"
                            >
                                <option value="">Seleccionar...</option>
                                {activeServices.map(s => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs text-gray-500 mb-1">Días</label>
                        <div className="flex gap-1">
                            {[1,2,3,4,5,6,7].map(d => (
                                <button
                                    key={d}
                                    type="button"
                                    title={DAY_NAMES[d - 1]}
                                    onClick={() => toggleDay(d)}
                                    className={`w-8 h-8 rounded text-xs font-medium transition-colors ${
                                        form.days.includes(d)
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-white text-gray-400 border border-gray-200 hover:border-blue-300'
                                    }`}
                                >
                                    {DAY_LABELS[d - 1]}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="w-32">
                        <label className="block text-xs text-gray-500 mb-1">Precio/día (€)</label>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.unit_price}
                            onChange={e => setForm(f => ({ ...f, unit_price: e.target.value }))}
                            className="input text-sm py-1.5"
                            placeholder="0.00"
                        />
                    </div>

                    {error && (
                        <p className="text-xs text-red-600">{error}</p>
                    )}

                    <div className="flex gap-2 justify-end">
                        <button
                            onClick={() => { setShowForm(false); setError(''); }}
                            className="btn-secondary text-sm py-1.5 px-3 flex items-center gap-1"
                        >
                            <X className="w-3.5 h-3.5" />
                            Cancelar
                        </button>
                        <button
                            onClick={handleAdd}
                            disabled={isSaving}
                            className="btn-primary text-sm py-1.5 px-3 flex items-center gap-1 disabled:opacity-50"
                        >
                            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Guardar
                        </button>
                    </div>
                </div>
            )}

            {/* Modal de error */}
            {errorModal && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
                    onClick={() => setErrorModal(null)}
                >
                    <div
                        className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 animate-fadeIn"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex flex-col items-center text-center">
                            <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mb-4">
                                <AlertCircle className="w-7 h-7 text-red-600" />
                            </div>
                            <h3 className="text-lg font-semibold text-gray-900 mb-2">{errorModal.title}</h3>
                            <p className="text-sm text-gray-600 mb-6">{errorModal.message}</p>
                            <button
                                onClick={() => setErrorModal(null)}
                                className="btn-primary w-full"
                                autoFocus
                            >
                                Aceptar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
