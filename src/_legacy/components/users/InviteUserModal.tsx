import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
    X,
    UserPlus,
    Loader2,
    AlertCircle,
    CheckCircle,
    Mail,
    User,
    Phone,
    Shield,
} from 'lucide-react';
import type { UserRole } from '../../types';

const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = [
    { value: 'admin', label: 'Administrador', description: 'Acceso completo a la organización' },
    { value: 'coordinator', label: 'Coordinador', description: 'Gestiona sedes y personal' },
    { value: 'monitor', label: 'Monitor', description: 'Asistencia y niños del casal' },
    { value: 'kitchen_staff', label: 'Cocina', description: 'Gestión de comedor y dietas' },
    { value: 'driver', label: 'Transporte', description: 'Rutas y transporte escolar' },
    { value: 'medical_staff', label: 'Sanitario', description: 'Información médica y botiquín' },
    { value: 'parent', label: 'Padre/Madre', description: 'Portal familiar, ausencias y mensajes' },
    { value: 'viewer', label: 'Visualizador', description: 'Solo lectura, sin editar' },
];

interface InviteUserModalProps {
    organizationId: string;
    onClose: () => void;
    onSuccess?: () => void;
}

export function InviteUserModal({ organizationId, onClose, onSuccess }: InviteUserModalProps) {
    const [form, setForm] = useState({
        email: '',
        role: '' as UserRole | '',
        first_name: '',
        last_name: '',
        phone: '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setForm((prev) => ({ ...prev, [field]: e.target.value }));

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.email || !form.role) {
            setError('El email y el rol son obligatorios.');
            return;
        }

        setError('');
        setIsSaving(true);

        try {
            // Get current user session for the Authorization header
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error('No hay sesión activa.');

            const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
            const functionUrl = `${supabaseUrl}/functions/v1/invite-user`;

            const res = await fetch(functionUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({
                    email: form.email,
                    role: form.role,
                    first_name: form.first_name || undefined,
                    last_name: form.last_name || undefined,
                    phone: form.phone || undefined,
                    organization_id: organizationId,
                }),
            });

            const result = await res.json();
            if (!result.success) throw new Error(result.error || 'Error al enviar la invitación.');

            setSuccess(true);
            onSuccess?.();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error inesperado.');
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
                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <UserPlus className="w-5 h-5 text-blue-600" />
                        Invitar Usuario
                    </h2>
                    <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Success state */}
                {success ? (
                    <div className="text-center py-8">
                        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <CheckCircle className="w-8 h-8 text-green-600" />
                        </div>
                        <h3 className="text-lg font-semibold text-gray-900 mb-1">
                            ¡Invitación enviada!
                        </h3>
                        <p className="text-gray-500 mb-6">
                            Se ha enviado un correo a <strong>{form.email}</strong> con el enlace para configurar su contraseña.
                        </p>
                        <button onClick={onClose} className="btn-primary">
                            Cerrar
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleInvite} className="space-y-4">
                        {error && (
                            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Email */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Email <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    type="email"
                                    value={form.email}
                                    onChange={set('email')}
                                    className="input pl-10"
                                    placeholder="usuario@ejemplo.com"
                                    required
                                    autoFocus
                                />
                            </div>
                        </div>

                        {/* Role */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Rol <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <Shield className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <select
                                    value={form.role}
                                    onChange={set('role')}
                                    className="input pl-10"
                                    required
                                >
                                    <option value="">-- Seleccionar rol --</option>
                                    {ROLE_OPTIONS.map((r) => (
                                        <option key={r.value} value={r.value}>
                                            {r.label} — {r.description}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Name */}
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                                <div className="relative">
                                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                    <input
                                        type="text"
                                        value={form.first_name}
                                        onChange={set('first_name')}
                                        className="input pl-10"
                                        placeholder="Ana"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Apellidos</label>
                                <input
                                    type="text"
                                    value={form.last_name}
                                    onChange={set('last_name')}
                                    className="input"
                                    placeholder="García López"
                                />
                            </div>
                        </div>

                        {/* Phone */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
                            <div className="relative">
                                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    type="tel"
                                    value={form.phone}
                                    onChange={set('phone')}
                                    className="input pl-10"
                                    placeholder="600 000 000"
                                />
                            </div>
                        </div>

                        {/* Info box */}
                        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-700">
                            El usuario recibirá un email con un enlace para establecer su contraseña
                            y acceder directamente al panel de control.
                        </div>

                        {/* Actions */}
                        <div className="flex justify-end gap-3 pt-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="btn-secondary"
                                disabled={isSaving}
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving || !form.email || !form.role}
                                className="btn-primary inline-flex items-center gap-2"
                            >
                                {isSaving ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <UserPlus className="w-4 h-4" />
                                )}
                                {isSaving ? 'Enviando...' : 'Enviar Invitación'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
