import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import type { PortalSettings } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { User, Lock, CheckCircle, AlertCircle, Loader2, Globe } from 'lucide-react';

export function SettingsPage() {
    const { user } = useAuth();
    const { portalSettings, setPortalSettings } = useDataStore();

    const isAdmin = ['super_admin', 'admin', 'coordinator'].includes(user?.role ?? '');

    // Portal settings — auto-save on toggle
    const [portalSavingKey, setPortalSavingKey] = useState<keyof PortalSettings | null>(null);
    const [portalError, setPortalError] = useState('');

    const handlePortalToggle = async (key: keyof PortalSettings) => {
        if (!user?.organization_id || portalSavingKey) return;
        const newSettings = { ...portalSettings, [key]: !portalSettings[key] };
        setPortalSettings(newSettings);
        setPortalSavingKey(key);
        setPortalError('');
        const { error } = await supabase
            .from('organizations')
            .update({ portal_settings: newSettings })
            .eq('id', user.organization_id);
        if (error) {
            setPortalSettings(portalSettings);
            setPortalError(error.message);
        }
        setPortalSavingKey(null);
    };

    // Profile form
    const [fullName, setFullName] = useState(user?.full_name ?? '');
    const [phone, setPhone] = useState(user?.phone ?? '');
    const [profileSaving, setProfileSaving] = useState(false);
    const [profileSuccess, setProfileSuccess] = useState(false);
    const [profileError, setProfileError] = useState('');

    // Password form
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [passwordSaving, setPasswordSaving] = useState(false);
    const [passwordSuccess, setPasswordSuccess] = useState(false);
    const [passwordError, setPasswordError] = useState('');

    const handleProfileSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setProfileError('');
        setProfileSaving(true);

        const { error } = await supabase
            .from('profiles')
            .update({ full_name: fullName, phone })
            .eq('id', user!.id);

        if (error) {
            setProfileError(error.message);
        } else {
            setProfileSuccess(true);
            setTimeout(() => setProfileSuccess(false), 3000);
        }
        setProfileSaving(false);
    };

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();
        setPasswordError('');

        if (newPassword.length < 8) {
            setPasswordError('La contraseña debe tener al menos 8 caracteres.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordError('Las contraseñas no coinciden.');
            return;
        }

        setPasswordSaving(true);
        const { error } = await supabase.auth.updateUser({ password: newPassword });

        if (error) {
            setPasswordError(error.message);
        } else {
            setPasswordSuccess(true);
            setNewPassword('');
            setConfirmPassword('');
            setTimeout(() => setPasswordSuccess(false), 3000);
        }
        setPasswordSaving(false);
    };

    const getRoleLabel = (role: string) => {
        const labels: Record<string, string> = {
            super_admin: 'Super Admin',
            admin: 'Administrador',
            coordinator: 'Coordinador',
            monitor: 'Monitor',
            parent: 'Padre/Madre',
        };
        return labels[role] || role;
    };

    return (
        <div className="space-y-6 animate-fadeIn max-w-2xl">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">Configuración</h1>
                <p className="text-gray-500 mt-1">Gestiona tu perfil y preferencias</p>
            </div>

            {/* Profile */}
            <div className="card">
                <h2 className="font-semibold text-gray-900 mb-5 flex items-center gap-2">
                    <User className="w-5 h-5 text-gray-500" />
                    Perfil
                </h2>

                {/* Avatar + role */}
                <div className="flex items-center gap-4 mb-6">
                    <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center text-2xl font-bold text-blue-600">
                        {user?.full_name?.charAt(0) ?? 'U'}
                    </div>
                    <div>
                        <p className="font-medium text-gray-900">{user?.full_name}</p>
                        <p className="text-sm text-gray-500">{user?.email}</p>
                        <span className="inline-block mt-1 px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs font-medium">
                            {getRoleLabel(user?.role ?? '')}
                        </span>
                    </div>
                </div>

                <form onSubmit={handleProfileSave} className="space-y-4">
                    {profileSuccess && (
                        <div className="p-3 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-green-800 text-sm">
                            <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
                            Perfil actualizado correctamente.
                        </div>
                    )}
                    {profileError && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-800 text-sm">
                            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                            {profileError}
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nombre completo</label>
                        <input
                            type="text"
                            value={fullName}
                            onChange={e => setFullName(e.target.value)}
                            className="input"
                            required
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
                        <input
                            type="tel"
                            value={phone}
                            onChange={e => setPhone(e.target.value)}
                            className="input"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                        <input
                            type="email"
                            value={user?.email ?? ''}
                            className="input bg-gray-50 cursor-not-allowed"
                            disabled
                        />
                        <p className="text-xs text-gray-400 mt-1">El email no se puede modificar desde aquí.</p>
                    </div>

                    <div className="flex justify-end">
                        <button type="submit" disabled={profileSaving} className="btn-primary flex items-center gap-2">
                            {profileSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {profileSaving ? 'Guardando...' : 'Guardar cambios'}
                        </button>
                    </div>
                </form>
            </div>

            {/* Password */}
            <div className="card">
                <h2 className="font-semibold text-gray-900 mb-5 flex items-center gap-2">
                    <Lock className="w-5 h-5 text-gray-500" />
                    Cambiar Contraseña
                </h2>

                <form onSubmit={handlePasswordChange} className="space-y-4">
                    {passwordSuccess && (
                        <div className="p-3 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-green-800 text-sm">
                            <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
                            Contraseña actualizada correctamente.
                        </div>
                    )}
                    {passwordError && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-800 text-sm">
                            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                            {passwordError}
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nueva contraseña</label>
                        <input
                            type="password"
                            value={newPassword}
                            onChange={e => setNewPassword(e.target.value)}
                            className="input"
                            required
                            minLength={8}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Confirmar contraseña</label>
                        <input
                            type="password"
                            value={confirmPassword}
                            onChange={e => setConfirmPassword(e.target.value)}
                            className="input"
                            required
                        />
                    </div>

                    <div className="flex justify-end">
                        <button type="submit" disabled={passwordSaving} className="btn-primary flex items-center gap-2">
                            {passwordSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {passwordSaving ? 'Cambiando...' : 'Cambiar contraseña'}
                        </button>
                    </div>
                </form>
            </div>
            {/* Portal de padres — solo admin */}
            {isAdmin && (
                <div className="card">
                    <h2 className="font-semibold text-gray-900 mb-1 flex items-center gap-2">
                        <Globe className="w-5 h-5 text-gray-500" />
                        Portal de padres
                    </h2>
                    <p className="text-sm text-gray-500 mb-4">Activa o desactiva funciones del portal familiar. Los cambios se aplican en tiempo real para todos los padres.</p>

                    {portalError && (
                        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-800 text-sm">
                            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                            {portalError}
                        </div>
                    )}

                    <div className="space-y-3">
                        {([
                            { key: 'requests_enabled',       label: 'Solicitudes de centro',  desc: 'Los padres pueden solicitar cambios de centro o nuevas inscripciones.' },
                            { key: 'communications_enabled', label: 'Comunicaciones',          desc: 'Los padres pueden leer y enviar mensajes desde el portal.' },
                            { key: 'services_enabled',       label: 'Gestión de servicios',   desc: 'Los padres pueden activar o desactivar servicios (acollida, menjador, etc.).' },
                        ] as { key: keyof PortalSettings; label: string; desc: string }[]).map(({ key, label, desc }) => (
                            <div key={key} className="flex items-center justify-between gap-4 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors">
                                <div className="min-w-0">
                                    <p className="text-sm font-medium text-gray-800">{label}</p>
                                    <p className="text-xs text-gray-400 mt-0.5">{desc}</p>
                                </div>
                                {portalSavingKey === key ? (
                                    <Loader2 className="w-5 h-5 text-indigo-400 animate-spin flex-shrink-0" />
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => handlePortalToggle(key)}
                                        disabled={portalSavingKey !== null}
                                        className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60 ${
                                            portalSettings[key] ? 'bg-indigo-600' : 'bg-gray-300'
                                        }`}
                                        aria-checked={portalSettings[key]}
                                        role="switch"
                                    >
                                        <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
                                            portalSettings[key] ? 'translate-x-5' : 'translate-x-0'
                                        }`} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
