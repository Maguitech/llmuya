import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import { supabase } from '../../lib/supabase';
import {
    ArrowLeft,
    Save,
    AlertTriangle,
    User,
    Calendar,
    Clock,
    Bell,
    Loader2,
    AlertCircle,
    Camera,
    X
} from 'lucide-react';
import type { Incident, Alert } from '../../types';
import { sendPush } from '../../lib/pushUtils';

export function IncidentEditorPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { incidents, addIncident, updateIncident, addAlert, children, enrollments } = useDataStore();
    const scope = useAttendanceScope();

    const isNew = !id;
    const existingIncident = !isNew ? incidents.find(i => i.id === id) : null;

    // Non-admins (coordinators, monitors) only pick children from their scoped camps
    const selectableChildren = scope.mode === 'admin' ? children : children.filter(c =>
        enrollments.some(e =>
            e.child_id === c.id && e.status !== 'cancelled' && scope.campIds.includes(e.camp_id)
        )
    );

    const [formData, setFormData] = useState<Partial<Incident>>(() => existingIncident ?? {
        title: '',
        description: '',
        type: 'other',
        severity: 'low',
        status: 'reported',
        date: new Date().toISOString().split('T')[0],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        child_id: '',
        parent_notified: false,
        follow_up_required: false,
        medical_attention_required: false,
    });

    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    // ── Fotos adjuntas ──────────────────────────────────────────────────────
    const BUCKET = 'incident-photos';
    const [newPhotos, setNewPhotos] = useState<File[]>([]);                   // pendientes de subir
    const [existingPhotos, setExistingPhotos] = useState<string[]>(existingIncident?.attachments ?? []);
    const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});   // path -> signed URL
    const [viewPhoto, setViewPhoto] = useState<string | null>(null);          // URL del visor

    // Signed URLs para las fotos ya guardadas (bucket privado)
    useEffect(() => {
        let cancelled = false;
        (async () => {
            const missing = existingPhotos.filter(p => !photoUrls[p]);
            if (missing.length === 0) return;
            const entries: [string, string][] = [];
            for (const path of missing) {
                const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
                if (data?.signedUrl) entries.push([path, data.signedUrl]);
            }
            if (!cancelled && entries.length > 0) {
                setPhotoUrls(prev => ({ ...prev, ...Object.fromEntries(entries) }));
            }
        })();
        return () => { cancelled = true; };
    }, [existingPhotos]); // eslint-disable-line react-hooks/exhaustive-deps

    const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []).filter(f => f.type.startsWith('image/'));
        if (files.length > 0) setNewPhotos(prev => [...prev, ...files]);
        e.target.value = ''; // permitir volver a elegir el mismo archivo
    };

    const uploadPhotos = async (incidentId: string): Promise<string[]> => {
        const paths: string[] = [];
        for (const file of newPhotos) {
            const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
            const path = `${user!.organization_id}/${incidentId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
            const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false });
            if (upErr) throw new Error('Error subiendo foto: ' + upErr.message);
            paths.push(path);
        }
        return paths;
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        if (type === 'checkbox') {
            setFormData(prev => ({ ...prev, [name]: (e.target as HTMLInputElement).checked }));
        } else {
            setFormData(prev => ({ ...prev, [name]: value }));
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!user?.organization_id) {
            setError('Tu usuario no tiene una organización asignada.');
            return;
        }
        if (!formData.title || !formData.child_id || !formData.date) {
            setError('Por favor completa los campos obligatorios.');
            return;
        }

        setIsSaving(true);

        try {
            const payload = {
                organization_id: user.organization_id,
                child_id: formData.child_id || null,
                date: formData.date!,
                time: formData.time || null,
                type: formData.type!,
                severity: formData.severity!,
                status: formData.status!,
                title: formData.title!,
                description: formData.description || '',
                location: formData.location || null,
                immediate_actions_taken: formData.immediate_actions_taken || null,
                resolution: formData.resolution || null,
                follow_up_required: formData.follow_up_required ?? false,
                parent_notified: formData.parent_notified ?? false,
                parent_notified_at: formData.parent_notified && !existingIncident?.parent_notified_at
                    ? new Date().toISOString()
                    : formData.parent_notified_at ?? null,
                medical_attention_required: formData.medical_attention_required ?? false,
            };

            if (isNew) {
                const { data: inserted, error: insertError } = await supabase
                    .from('incidents')
                    .insert(payload)
                    .select()
                    .single();

                if (insertError) throw new Error(insertError.message);

                // Subir fotos y vincularlas a la incidencia recién creada
                let attachments: string[] = [];
                if (newPhotos.length > 0) {
                    attachments = await uploadPhotos(inserted.id);
                    await supabase.from('incidents').update({ attachments }).eq('id', inserted.id);
                }
                addIncident({ ...inserted, attachments } as Incident);

                // Push: notify parents if checked
                if (formData.parent_notified && formData.child_id) {
                    sendPush({
                        organization_id: user.organization_id,
                        target: { type: 'child_parents', child_id: formData.child_id },
                        title: `Incidencia: ${formData.title}`,
                        body: formData.description?.substring(0, 120) || 'Se ha registrado una incidencia con tu hijo/a.',
                        action_url: '/communications',
                        tag: 'incident',
                        related_child_id: formData.child_id,
                        related_incident_id: inserted.id,
                    });
                }

                // Create alert for high severity incidents
                const isHighSeverity = formData.severity === 'high' || formData.severity === 'critical' || formData.medical_attention_required;
                if (isHighSeverity) {
                    const alertPayload = {
                        organization_id: user.organization_id,
                        type: formData.medical_attention_required ? 'medical_alert' : 'incident_reported',
                        priority: formData.severity === 'critical' ? 'critical' : 'high',
                        status: 'active',
                        child_id: formData.child_id,
                        incident_id: inserted.id,
                        title: `Incidencia ${formData.severity === 'critical' ? 'CRÍTICA' : 'Alta'}: ${formData.title}`,
                        message: formData.description || '',
                        recommended_action: formData.medical_attention_required
                            ? 'Revisar ficha médica y contactar familia'
                            : 'Revisar detalles y contactar coordinador',
                    };
                    const { data: alertData } = await supabase.from('alerts').insert(alertPayload).select().single();
                    if (alertData) addAlert(alertData as Alert);

                    // Push: notify admin/coordinator of high severity
                    sendPush({
                        organization_id: user.organization_id,
                        target: { type: 'roles', roles: ['super_admin', 'admin', 'coordinator'] },
                        title: `⚠️ Incidencia ${formData.severity === 'critical' ? 'CRÍTICA' : 'Alta'}: ${formData.title}`,
                        body: formData.description?.substring(0, 120) || '',
                        action_url: `/incidents/${inserted.id}`,
                        tag: 'incident-alert',
                        related_child_id: formData.child_id,
                        related_incident_id: inserted.id,
                    });
                }
            } else {
                // Subir fotos nuevas, conservar las existentes y limpiar las eliminadas
                const uploaded = newPhotos.length > 0 ? await uploadPhotos(id!) : [];
                const attachments = [...existingPhotos, ...uploaded];
                const removed = (existingIncident?.attachments ?? []).filter(p => !existingPhotos.includes(p));
                if (removed.length > 0) {
                    await supabase.storage.from(BUCKET).remove(removed);
                }

                const { error: updateError } = await supabase
                    .from('incidents')
                    .update({ ...payload, attachments })
                    .eq('id', id!);

                if (updateError) throw new Error(updateError.message);
                updateIncident(id!, { ...payload, attachments } as Partial<Incident>);
            }

            navigate('/incidents');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error guardando la incidencia');
        } finally {
            setIsSaving(false);
        }
    };

    if (!isNew && !existingIncident) {
        return <div className="text-center py-12 text-gray-500">Incidencia no encontrada</div>;
    }

    return (
        <div className="max-w-3xl mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/incidents')}
                    className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                    <ArrowLeft className="w-5 h-5 text-gray-500" />
                </button>
                <h1 className="text-2xl font-bold text-gray-900">
                    {isNew ? 'Nueva Incidencia' : 'Editar Incidencia'}
                </h1>
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-700">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="card space-y-6">
                {/* Basic Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                    <div className="md:col-span-2">
                        <label className="label">Título de la incidencia *</label>
                        <input
                            type="text"
                            name="title"
                            value={formData.title}
                            onChange={handleChange}
                            className="input"
                            placeholder="Ej: Caída en el patio"
                            required
                        />
                    </div>

                    <div>
                        <label className="label">Niño/a *</label>
                        <div className="relative">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                            <select
                                name="child_id"
                                value={formData.child_id}
                                onChange={handleChange}
                                className="input pl-10"
                                required
                            >
                                <option value="">Seleccionar niño/a</option>
                                {selectableChildren.map(child => (
                                    <option key={child.id} value={child.id}>
                                        {child.first_name} {child.last_name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="label">Tipo *</label>
                        <select
                            name="type"
                            value={formData.type}
                            onChange={handleChange}
                            className="input"
                            required
                        >
                            <option value="injury">Lesión/Herida</option>
                            <option value="illness">Enfermedad</option>
                            <option value="behavior">Conducta</option>
                            <option value="conflict">Conflicto</option>
                            <option value="absence">Ausencia no justificada</option>
                            <option value="allergy_reaction">Reacción Alérgica</option>
                            <option value="medication">Medicación</option>
                            <option value="pickup">Recogida</option>
                            <option value="equipment">Material</option>
                            <option value="other">Otro</option>
                        </select>
                    </div>

                    <div>
                        <label className="label">Fecha *</label>
                        <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                            <input
                                type="date"
                                name="date"
                                value={formData.date}
                                onChange={handleChange}
                                className="input pl-10"
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <label className="label">Hora *</label>
                        <div className="relative">
                            <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                            <input
                                type="time"
                                name="time"
                                value={formData.time}
                                onChange={handleChange}
                                className="input pl-10"
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <label className="label">Severidad *</label>
                        <select
                            name="severity"
                            value={formData.severity}
                            onChange={handleChange}
                            className={`input font-medium ${formData.severity === 'critical' ? 'text-red-600 bg-red-50 border-red-200' :
                                formData.severity === 'high' ? 'text-orange-600 bg-orange-50 border-orange-200' :
                                    formData.severity === 'medium' ? 'text-amber-600 bg-amber-50 border-amber-200' :
                                        'text-green-600 bg-green-50 border-green-200'
                                }`}
                        >
                            <option value="low">Baja</option>
                            <option value="medium">Media</option>
                            <option value="high">Alta</option>
                            <option value="critical">Crítica</option>
                        </select>
                    </div>

                    <div>
                        <label className="label">Estado</label>
                        <select
                            name="status"
                            value={formData.status}
                            onChange={handleChange}
                            className="input"
                        >
                            <option value="reported">Reportada</option>
                            <option value="under_review">En revisión</option>
                            <option value="parent_notified">Padre notificado</option>
                            <option value="resolved">Resuelta</option>
                            <option value="escalated">Escalada</option>
                        </select>
                    </div>
                </div>

                <div>
                    <label className="label">Descripción Detallada *</label>
                    <textarea
                        name="description"
                        value={formData.description}
                        onChange={handleChange}
                        className="input min-h-[120px]"
                        placeholder="Describa qué sucedió, dónde y quiénes estuvieron involucrados..."
                        required
                    />
                </div>

                {/* Fotos */}
                <div className="border-t border-gray-100 pt-6 space-y-3">
                    <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                        <Camera className="w-5 h-5 text-blue-500" />
                        Fotos <span className="text-sm font-normal text-gray-400">(opcional — heridas, material dañado, etc.)</span>
                    </h3>

                    <div className="flex flex-wrap gap-3">
                        {/* Fotos ya guardadas */}
                        {existingPhotos.map(path => (
                            <div key={path} className="relative group">
                                {photoUrls[path] ? (
                                    <img
                                        src={photoUrls[path]}
                                        alt="Foto de la incidencia"
                                        className="w-24 h-24 object-cover rounded-lg border border-gray-200 cursor-pointer"
                                        onClick={() => setViewPhoto(photoUrls[path])}
                                    />
                                ) : (
                                    <div className="w-24 h-24 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center">
                                        <Loader2 className="w-5 h-5 text-gray-300 animate-spin" />
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setExistingPhotos(prev => prev.filter(p => p !== path))}
                                    className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center shadow hover:bg-red-600"
                                    title="Quitar foto"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        ))}

                        {/* Fotos nuevas (aún sin subir) */}
                        {newPhotos.map((file, i) => (
                            <div key={i} className="relative group">
                                <img
                                    src={URL.createObjectURL(file)}
                                    alt={file.name}
                                    className="w-24 h-24 object-cover rounded-lg border-2 border-blue-200 cursor-pointer"
                                    onClick={() => setViewPhoto(URL.createObjectURL(file))}
                                />
                                <button
                                    type="button"
                                    onClick={() => setNewPhotos(prev => prev.filter((_, j) => j !== i))}
                                    className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center shadow hover:bg-red-600"
                                    title="Quitar foto"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        ))}

                        {/* Botón añadir */}
                        <label className="w-24 h-24 rounded-lg border-2 border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50 flex flex-col items-center justify-center cursor-pointer text-gray-400 hover:text-blue-500 transition-colors">
                            <Camera className="w-6 h-6 mb-1" />
                            <span className="text-[10px] font-medium">Añadir foto</span>
                            <input
                                type="file"
                                accept="image/*"
                                multiple
                                onChange={handlePhotoSelect}
                                className="hidden"
                            />
                        </label>
                    </div>
                    <p className="text-xs text-gray-400">En el móvil puedes hacer la foto directamente con la cámara. Las fotos se guardan de forma privada.</p>
                </div>

                <div className="border-t border-gray-100 pt-6 space-y-4">
                    <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                        <AlertTriangle className="w-5 h-5 text-amber-500" />
                        Acciones y Notificaciones
                    </h3>

                    <div className="flex flex-col gap-3">
                        <label className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors">
                            <input
                                type="checkbox"
                                name="medical_attention_required"
                                checked={formData.medical_attention_required}
                                onChange={handleChange}
                                className="w-5 h-5 text-red-600 rounded focus:ring-red-500"
                            />
                            <div className="flex-1">
                                <span className="font-medium text-gray-900">Requiere Atención Médica</span>
                                <p className="text-sm text-gray-500">Marcar si se administraron primeros auxilios o se derivó a servicios médicos</p>
                            </div>
                        </label>

                        <label className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors">
                            <input
                                type="checkbox"
                                name="parent_notified"
                                checked={formData.parent_notified}
                                onChange={handleChange}
                                className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
                            />
                            <div className="flex-1">
                                <span className="font-medium text-gray-900">Notificar a Padres</span>
                                <p className="text-sm text-gray-500">Enviar notificación automática a la familia a través de la app</p>
                            </div>
                            <Bell className={`w-5 h-5 ${formData.parent_notified ? 'text-blue-600' : 'text-gray-300'}`} />
                        </label>
                    </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                    <button
                        type="button"
                        onClick={() => navigate('/incidents')}
                        className="btn-secondary"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="btn-primary flex items-center gap-2 disabled:opacity-50"
                    >
                        {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        {isSaving ? 'Guardando...' : 'Guardar Incidencia'}
                    </button>
                </div>
            </form>

            {/* Visor de foto a pantalla completa */}
            {viewPhoto && (
                <div
                    className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
                    onClick={() => setViewPhoto(null)}
                >
                    <img
                        src={viewPhoto}
                        alt="Foto de la incidencia"
                        className="max-w-full max-h-full rounded-lg shadow-2xl"
                        onClick={e => e.stopPropagation()}
                    />
                    <button
                        onClick={() => setViewPhoto(null)}
                        className="absolute top-4 right-4 w-10 h-10 bg-white/20 hover:bg-white/30 text-white rounded-full flex items-center justify-center"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
            )}
        </div>
    );
}
