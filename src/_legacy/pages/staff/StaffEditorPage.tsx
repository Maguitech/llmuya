import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Save,
    ArrowLeft,
    User,
    Mail,
    Phone,
    Award,
    FileText,
    CheckCircle,
    Plus,
    Loader2,
    AlertCircle,
    Send,
} from 'lucide-react';
import type { Staff } from '../../types';

export function StaffEditorPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { staff, addStaff, updateStaff } = useDataStore();

    const isNew = !id || id === 'new';
    const cachedMember = !isNew && id ? staff.find(s => s.id === id) : null;

    const [formData, setFormData] = useState<Partial<Staff>>(() => cachedMember ?? {
        full_name: '',
        first_name: '',
        last_name: '',
        email: '',
        phone: '',
        role: 'monitor',
        dni: '',
        certifications: [],
        skills: [],
        is_active: true,
    });

    const [sendInvite, setSendInvite] = useState(true);
    const [newCertification, setNewCertification] = useState('');
    const [newSkill, setNewSkill] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const [inviteWarning, setInviteWarning] = useState('');

    // If editing and member not in cache, redirect
    useEffect(() => {
        if (!isNew && id && !cachedMember) {
            navigate('/admin/staff');
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const handleSubmit = async (e: { preventDefault(): void }) => {
        e.preventDefault();
        setError('');
        setInviteWarning('');

        const orgId = user?.organization_id;
        if (!orgId) {
            setError('Tu usuario no tiene organización asignada.');
            return;
        }

        setIsSaving(true);

        try {
            const fullName = formData.full_name ||
                [formData.first_name, formData.last_name].filter(Boolean).join(' ');

            if (isNew) {
                // ── Insert into Supabase ──
                const { data: inserted, error: insertError } = await supabase
                    .from('staff')
                    .insert({
                        organization_id: orgId,
                        full_name: fullName,
                        first_name: formData.first_name || null,
                        last_name: formData.last_name || null,
                        email: formData.email || null,
                        phone: formData.phone || null,
                        role: formData.role,
                        dni: formData.dni || null,
                        certifications: formData.certifications || [],
                        skills: formData.skills || [],
                        is_active: formData.is_active ?? true,
                    })
                    .select()
                    .single();

                if (insertError) throw new Error(insertError.message);

                addStaff(inserted);

                // ── Send platform invite if requested ──
                if (sendInvite && formData.email) {
                    try {
                        const { data: { session } } = await supabase.auth.getSession();
                        if (session) {
                            const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
                            const res = await fetch(`${supabaseUrl}/functions/v1/invite-user`, {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Authorization': `Bearer ${session.access_token}`,
                                },
                                body: JSON.stringify({
                                    email: formData.email,
                                    role: formData.role,
                                    first_name: formData.first_name || undefined,
                                    last_name: formData.last_name || undefined,
                                    full_name: fullName || undefined,
                                    phone: formData.phone || undefined,
                                    organization_id: orgId,
                                }),
                            });

                            const result = await res.json();
                            if (!result.success) {
                                setInviteWarning(
                                    `Personal guardado, pero el email de invitación no se pudo enviar: ${result.error}`
                                );
                                setIsSaving(false);
                                return; // stay on page to show warning
                            }
                        }
                    } catch {
                        setInviteWarning(
                            'Personal guardado, pero no se pudo contactar con el servicio de invitaciones.'
                        );
                        setIsSaving(false);
                        return;
                    }
                }
            } else if (id) {
                // ── Update in Supabase ──
                const { error: updateError } = await supabase
                    .from('staff')
                    .update({
                        full_name: fullName,
                        first_name: formData.first_name || null,
                        last_name: formData.last_name || null,
                        email: formData.email || null,
                        phone: formData.phone || null,
                        role: formData.role,
                        dni: formData.dni || null,
                        certifications: formData.certifications || [],
                        skills: formData.skills || [],
                        is_active: formData.is_active ?? true,
                    })
                    .eq('id', id)
                    .eq('organization_id', orgId);

                if (updateError) throw new Error(updateError.message);

                updateStaff(id, formData);
            }

            navigate('/admin/staff');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al guardar.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
        }));
    };

    const handleAddCertification = () => {
        if (newCertification.trim()) {
            setFormData(prev => ({
                ...prev,
                certifications: [...(prev.certifications || []), newCertification.trim()],
            }));
            setNewCertification('');
        }
    };

    const handleAddSkill = () => {
        if (newSkill.trim()) {
            setFormData(prev => ({
                ...prev,
                skills: [...(prev.skills || []), newSkill.trim()],
            }));
            setNewSkill('');
        }
    };

    const handleRemoveCertification = (index: number) => {
        setFormData(prev => ({
            ...prev,
            certifications: prev.certifications?.filter((_, i) => i !== index),
        }));
    };

    const handleRemoveSkill = (index: number) => {
        setFormData(prev => ({
            ...prev,
            skills: prev.skills?.filter((_, i) => i !== index),
        }));
    };

    return (
        <div className="max-w-4xl mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/admin/staff')}
                    className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">
                        {isNew ? 'Nuevo Miembro' : 'Editar Personal'}
                    </h1>
                    <p className="text-gray-500">
                        {isNew ? 'Registra un nuevo monitor o personal' : `Editando: ${formData.full_name}`}
                    </p>
                </div>
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-700">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <p>{error}</p>
                </div>
            )}

            {inviteWarning && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3 text-amber-800">
                    <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    <div>
                        <p className="font-medium">Aviso sobre la invitación</p>
                        <p className="text-sm mt-1">{inviteWarning}</p>
                        <button
                            onClick={() => navigate('/admin/staff')}
                            className="mt-3 btn-secondary text-sm"
                        >
                            Ir al listado de personal
                        </button>
                    </div>
                </div>
            )}

            {!inviteWarning && (
                <form onSubmit={handleSubmit} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Personal Info */}
                        <div className="card space-y-4 md:col-span-2">
                            <h2 className="text-lg font-semibold flex items-center gap-2">
                                <User className="w-5 h-5 text-blue-600" />
                                Información Personal
                            </h2>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="label">Nombre Completo</label>
                                    <input
                                        type="text"
                                        name="full_name"
                                        value={formData.full_name}
                                        onChange={handleChange}
                                        required
                                        className="input"
                                        placeholder="Ej: Laura García"
                                    />
                                </div>
                                <div>
                                    <label className="label">DNI / NIE</label>
                                    <input
                                        type="text"
                                        name="dni"
                                        value={formData.dni || ''}
                                        onChange={handleChange}
                                        className="input"
                                        placeholder="12345678X"
                                    />
                                </div>
                                <div>
                                    <label className="label">Email</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            type="email"
                                            name="email"
                                            value={formData.email || ''}
                                            onChange={handleChange}
                                            className="input pl-10"
                                            placeholder="email@ejemplo.com"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="label">Teléfono</label>
                                    <div className="relative">
                                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            type="tel"
                                            name="phone"
                                            value={formData.phone || ''}
                                            onChange={handleChange}
                                            className="input pl-10"
                                            placeholder="+34 600 000 000"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Role & Config */}
                        <div className="card space-y-4">
                            <h2 className="text-lg font-semibold flex items-center gap-2">
                                <FileText className="w-5 h-5 text-purple-600" />
                                Rol y Configuración
                            </h2>

                            <div className="space-y-4">
                                <div>
                                    <label className="label">Rol en el sistema</label>
                                    <select
                                        name="role"
                                        value={formData.role}
                                        onChange={handleChange}
                                        className="input"
                                    >
                                        <option value="monitor">Monitor</option>
                                        <option value="coordinator">Coordinador</option>
                                        <option value="admin">Administrador</option>
                                        <option value="super_admin">Super Admin</option>
                                        <option value="kitchen_staff">Personal de Cocina</option>
                                        <option value="driver">Conductor</option>
                                        <option value="medical_staff">Sanitario</option>
                                    </select>
                                </div>

                                {/* Active toggle */}
                                <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
                                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${formData.is_active ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`}>
                                        {formData.is_active && <CheckCircle className="w-4 h-4 text-white" />}
                                    </div>
                                    <input
                                        type="checkbox"
                                        name="is_active"
                                        checked={formData.is_active}
                                        onChange={(e) => setFormData(prev => ({ ...prev, is_active: e.target.checked }))}
                                        className="hidden"
                                    />
                                    <div>
                                        <p className="font-medium text-gray-900">Usuario Activo</p>
                                        <p className="text-sm text-gray-500">Puede acceder al sistema y ser asignado</p>
                                    </div>
                                </label>

                                {/* Invite toggle — only for new staff with email */}
                                {isNew && (
                                    <div className={`p-3 border rounded-lg transition-colors ${
                                        formData.email
                                            ? 'border-blue-200 bg-blue-50 cursor-pointer hover:bg-blue-100'
                                            : 'border-gray-100 bg-gray-50 opacity-60'
                                    }`}>
                                        <label className={`flex items-start gap-3 ${formData.email ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                                            <div className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 ${
                                                sendInvite && formData.email
                                                    ? 'bg-blue-600 border-blue-600'
                                                    : 'border-gray-300 bg-white'
                                            }`}>
                                                {sendInvite && formData.email && <CheckCircle className="w-4 h-4 text-white" />}
                                            </div>
                                            <input
                                                type="checkbox"
                                                checked={sendInvite && !!formData.email}
                                                onChange={(e) => setSendInvite(e.target.checked)}
                                                disabled={!formData.email}
                                                className="hidden"
                                            />
                                            <div>
                                                <p className="font-medium text-gray-900 flex items-center gap-1.5">
                                                    <Send className="w-3.5 h-3.5 text-blue-600" />
                                                    Enviar invitación de acceso
                                                </p>
                                                <p className="text-sm text-gray-500 mt-0.5">
                                                    {formData.email
                                                        ? `Se enviará un email a ${formData.email} para que establezca su contraseña y acceda a la plataforma.`
                                                        : 'Introduce un email para poder enviar la invitación.'
                                                    }
                                                </p>
                                            </div>
                                        </label>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Certifications & Skills */}
                        <div className="card space-y-4">
                            <h2 className="text-lg font-semibold flex items-center gap-2">
                                <Award className="w-5 h-5 text-amber-600" />
                                Cualificaciones
                            </h2>

                            <div className="space-y-4">
                                <div>
                                    <label className="label">Certificaciones</label>
                                    <div className="flex gap-2 mb-2">
                                        <input
                                            type="text"
                                            value={newCertification}
                                            onChange={(e) => setNewCertification(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddCertification())}
                                            className="input"
                                            placeholder="Ej: Monitor de Lleure"
                                        />
                                        <button type="button" onClick={handleAddCertification} className="btn-secondary px-3">
                                            <Plus className="w-5 h-5" />
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {formData.certifications?.map((cert, i) => (
                                            <span key={i} className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-1 rounded-md text-sm border border-amber-100">
                                                {cert}
                                                <button type="button" onClick={() => handleRemoveCertification(i)} className="hover:text-amber-900">&times;</button>
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="label">Habilidades</label>
                                    <div className="flex gap-2 mb-2">
                                        <input
                                            type="text"
                                            value={newSkill}
                                            onChange={(e) => setNewSkill(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddSkill())}
                                            className="input"
                                            placeholder="Ej: Guitarra, Primeros Auxilios"
                                        />
                                        <button type="button" onClick={handleAddSkill} className="btn-secondary px-3">
                                            <Plus className="w-5 h-5" />
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {formData.skills?.map((skill, i) => (
                                            <span key={i} className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-1 rounded-md text-sm border border-blue-100">
                                                {skill}
                                                <button type="button" onClick={() => handleRemoveSkill(i)} className="hover:text-blue-900">&times;</button>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex justify-end gap-4 pt-4">
                        <button
                            type="button"
                            onClick={() => navigate('/admin/staff')}
                            className="btn-secondary"
                            disabled={isSaving}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="btn-primary inline-flex items-center gap-2"
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    {sendInvite && formData.email && isNew ? 'Guardando y enviando...' : 'Guardando...'}
                                </>
                            ) : (
                                <>
                                    <Save className="w-5 h-5" />
                                    {isNew
                                        ? (sendInvite && formData.email ? 'Crear y Enviar Invitación' : 'Crear Personal')
                                        : 'Guardar Cambios'
                                    }
                                </>
                            )}
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
}
