import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useDataStore } from '../../stores/dataStore';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
    ArrowLeft,
    Send,
    Users,
    Loader2,
    AlertCircle,
    Reply
} from 'lucide-react';
import type { Communication, CommunicationType } from '../../types';
import { sendPush } from '../../lib/pushUtils';

const ADMIN_ROLES = ['super_admin', 'admin', 'coordinator'];
const MONITOR_ROLES = ['monitor'];

interface AdminProfile {
    id: string;
    full_name: string;
    role: string;
}

export function CommunicationComposerPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const { addCommunication, staff, families } = useDataStore();

    const replyTo: Communication | undefined = location.state?.replyTo;

    const isParent = user?.role === 'parent';
    const isMonitor = !!user?.role && MONITOR_ROLES.includes(user.role);

    // Admins/coordinators come from profiles table (they may not have a staff record).
    // Falls back to combining with any admin-role entries in the staff store.
    const [adminProfiles, setAdminProfiles] = useState<AdminProfile[]>([]);
    useEffect(() => {
        if (!user?.id) return;
        supabase
            .from('profiles')
            .select('id, full_name, role')
            .in('role', ADMIN_ROLES)
            .then(({ data, error: err }) => {
                if (err) console.error('[AdminProfiles]', err.message);
                if (data) setAdminProfiles(data.filter(p => p.id !== user.id));
            });
    }, [user?.id]);

    const [recipientType, setRecipientType] = useState<'individual' | 'group'>('individual');
    // For staff recipients: their profile user_id. For family recipients: their family id.
    const [recipientId, setRecipientId] = useState(replyTo?.from_user_id ?? '');
    const [recipientIsStaff, setRecipientIsStaff] = useState(replyTo ? replyTo.direction !== 'parent_to_staff' : false);
    const [subject, setSubject] = useState(replyTo?.subject ? `Re: ${replyTo.subject}` : '');
    const [message, setMessage] = useState('');
    const [type, setType] = useState<CommunicationType>('message');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const getDirection = () => {
        if (isParent) return 'parent_to_staff';
        if (recipientIsStaff) return 'staff_to_staff';
        return 'staff_to_parent';
    };

    const handleRecipientChange = (value: string, isStaff: boolean) => {
        setRecipientId(value);
        setRecipientIsStaff(isStaff);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!user?.organization_id) {
            setError('Tu usuario no tiene organización asignada.');
            return;
        }

        setIsSaving(true);

        try {
            const payload = {
                organization_id: user.organization_id,
                type,
                direction: getDirection(),
                status: 'sent',
                from_user_id: user.id,
                from_name: user.full_name,
                to_user_id: recipientType === 'individual' && recipientIsStaff ? recipientId || null : null,
                to_family_id: recipientType === 'individual' && !recipientIsStaff ? recipientId || null : null,
                subject,
                message,
                sent_at: new Date().toISOString(),
            };

            const { data, error: insertError } = await supabase
                .from('communications')
                .insert(payload)
                .select()
                .single();

            if (insertError) throw new Error(insertError.message);
            addCommunication(data);

            // Fire push notification (non-blocking)
            const pushTitle = subject;
            const pushBody = `${user.full_name}: ${message.substring(0, 120)}`;
            if (recipientType === 'individual' && recipientIsStaff && data.to_user_id) {
                sendPush({
                    organization_id: user.organization_id,
                    target: { type: 'user', user_id: data.to_user_id },
                    title: pushTitle, body: pushBody,
                    action_url: '/communications', tag: 'communication',
                    related_communication_id: data.id,
                });
            } else if (recipientType === 'individual' && !recipientIsStaff && data.to_family_id) {
                sendPush({
                    organization_id: user.organization_id,
                    target: { type: 'family', family_id: data.to_family_id },
                    title: pushTitle, body: pushBody,
                    action_url: '/communications', tag: 'communication',
                    related_communication_id: data.id,
                });
            } else if (recipientType === 'group') {
                // Broadcast → notify all parents
                sendPush({
                    organization_id: user.organization_id,
                    target: { type: 'role', role: 'parent' },
                    title: pushTitle, body: pushBody,
                    action_url: '/communications', tag: 'communication',
                    related_communication_id: data.id,
                });
            }

            navigate('/communications');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error enviando el mensaje');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="max-w-3xl mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/communications')}
                    className="p-2 hover:bg-gray-100 rounded-lg text-gray-500"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        {replyTo && <Reply className="w-6 h-6 text-blue-600" />}
                        {replyTo ? 'Responder' : 'Nuevo Mensaje'}
                    </h1>
                    <p className="text-gray-500">
                        {replyTo ? `Respondiendo a: ${replyTo.from_name || 'Desconocido'}` : 'Redactar comunicación'}
                    </p>
                </div>
            </div>

            <div className="card">
                <form onSubmit={handleSubmit} className="space-y-6">
                    {/* Recipient Selection */}
                    <div className="space-y-4">
                        <label className="block text-sm font-medium text-gray-700">Destinatario</label>

                        <div className="flex gap-4">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="radio"
                                    name="recipientType"
                                    checked={recipientType === 'individual'}
                                    onChange={() => setRecipientType('individual')}
                                    className="text-blue-600"
                                />
                                <span>Individual</span>
                            </label>

                            {!isParent && !isMonitor && (
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="radio"
                                        name="recipientType"
                                        checked={recipientType === 'group'}
                                        onChange={() => setRecipientType('group')}
                                        className="text-blue-600"
                                    />
                                    <span>Difusión (Todos)</span>
                                </label>
                            )}
                        </div>

                        {recipientType === 'individual' && (
                            <select
                                required
                                value={recipientId}
                                onChange={(e) => {
                                    const opt = e.target.options[e.target.selectedIndex];
                                    handleRecipientChange(e.target.value, opt.dataset.isstaff === 'true');
                                }}
                                className="input"
                            >
                                <option value="">Seleccionar destinatario...</option>

                                {/* Parent → administración */}
                                {isParent && (
                                    <optgroup label="Administración">
                                        {adminProfiles.map(p => (
                                            <option key={p.id} value={p.id} data-isstaff="true">
                                                {p.full_name}
                                            </option>
                                        ))}
                                    </optgroup>
                                )}

                                {/* Monitor → admin/coord + todas las familias */}
                                {isMonitor && (
                                    <>
                                        <optgroup label="Administración">
                                            {adminProfiles.map(p => (
                                                <option key={p.id} value={p.id} data-isstaff="true">
                                                    {p.full_name}
                                                </option>
                                            ))}
                                        </optgroup>
                                        <optgroup label="Familias">
                                            {families.map(f => (
                                                <option key={f.id} value={f.id} data-isstaff="false">
                                                    {f.primary_contact_name}
                                                </option>
                                            ))}
                                        </optgroup>
                                    </>
                                )}

                                {/* Admin/coord → todas las familias + personal */}
                                {!isParent && !isMonitor && (
                                    <>
                                        <optgroup label="Familias">
                                            {families.map(f => (
                                                <option key={f.id} value={f.id} data-isstaff="false">
                                                    {f.primary_contact_name}
                                                </option>
                                            ))}
                                        </optgroup>
                                        <optgroup label="Personal">
                                            {staff.filter(s => s.user_id && s.user_id !== user?.id).map(s => (
                                                <option key={s.id} value={s.user_id ?? ''} data-isstaff="true">
                                                    {s.full_name}
                                                </option>
                                            ))}
                                        </optgroup>
                                    </>
                                )}
                            </select>
                        )}

                        {recipientType === 'group' && (
                            <div className="p-4 bg-blue-50 text-blue-700 rounded-lg flex items-center gap-3">
                                <Users className="w-5 h-5" />
                                <p>Este mensaje se enviará a todas las familias activas.</p>
                            </div>
                        )}
                    </div>

                    {/* Message Type */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Mensaje</label>
                        <select
                            value={type}
                            onChange={(e) => setType(e.target.value as CommunicationType)}
                            className="input"
                        >
                            <option value="message">Mensaje General</option>
                            <option value="absence_notification">Notificación de Ausencia</option>
                            <option value="late_notification">Notificación de Retraso</option>
                            {!isParent && (
                                <>
                                    <option value="incident_notification">Notificación de Incidente</option>
                                    <option value="activity_update">Actualización de Actividad</option>
                                </>
                            )}
                            {!isParent && !isMonitor && (
                                <>
                                    <option value="general_announcement">Anuncio Importante</option>
                                    <option value="schedule_change">Cambio de Horario</option>
                                    <option value="payment_reminder">Recordatorio de Pago</option>
                                    <option value="document_request">Solicitud de Documentos</option>
                                    <option value="meal_change">Cambio de Menú</option>
                                    <option value="authorization_update">Actualización de Autorización</option>
                                </>
                            )}
                        </select>
                    </div>

                    {/* Subject */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Asunto</label>
                        <input
                            type="text"
                            required
                            value={subject}
                            onChange={(e) => setSubject(e.target.value)}
                            className="input"
                            placeholder="Ej: Ausencia mañana..."
                        />
                    </div>

                    {/* Message Body */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Mensaje</label>
                        <textarea
                            required
                            rows={6}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            className="input resize-none"
                            placeholder="Escribe tu mensaje aquí..."
                        />
                    </div>

                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                            <AlertCircle className="w-4 h-4 flex-shrink-0" />
                            {error}
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex justify-end pt-4">
                        <button type="submit" disabled={isSaving} className="btn-primary flex items-center gap-2 disabled:opacity-50">
                            {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                            {isSaving ? 'Enviando...' : 'Enviar Mensaje'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
