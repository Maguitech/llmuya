import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfigTabs } from '../../components/config/ConfigTabs';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import type { PortalSettings } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Plus,
    Search,
    Edit,
    Trash2,
    CheckCircle,
    XCircle,
    Coffee,
    Clock,
    Euro,
    AlertTriangle,
    Loader2,
    X,
    Globe,
} from 'lucide-react';
import type { Service } from '../../types';

type ModalState =
    | { phase: 'confirm_delete'; service: Service }
    | { phase: 'confirm_deactivate'; service: Service; errorMsg: string }
    | { phase: 'error'; message: string }
    | null;

export function ServicesListPage() {
    const { user } = useAuth();
    const { services, deleteService, updateService, portalSettings, setPortalSettings } = useDataStore();
    const [searchTerm, setSearchTerm] = useState('');
    const [modal, setModal] = useState<ModalState>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    // Portal settings — auto-save on toggle
    const [portalSavingKey, setPortalSavingKey] = useState<keyof PortalSettings | null>(null);
    const [portalError, setPortalError] = useState('');

    const handlePortalToggle = async (key: keyof PortalSettings) => {
        if (!user?.organization_id || portalSavingKey) return;
        const newSettings = { ...portalSettings, [key]: !portalSettings[key] };
        setPortalSettings(newSettings); // optimistic update
        setPortalSavingKey(key);
        setPortalError('');
        const { error } = await supabase
            .from('organizations')
            .update({ portal_settings: newSettings })
            .eq('id', user.organization_id);
        if (error) {
            setPortalSettings(portalSettings); // revert on error
            setPortalError(error.message);
        }
        setPortalSavingKey(null);
    };

    const filteredServices = services.filter(service =>
        service.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        service.code.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const openDeleteConfirm = (service: Service) => {
        setModal({ phase: 'confirm_delete', service });
    };

    const handleConfirmDelete = async () => {
        if (!modal || modal.phase !== 'confirm_delete') return;
        const { service } = modal;
        setIsProcessing(true);

        const { error } = await supabase.from('services').delete().eq('id', service.id);
        setIsProcessing(false);

        if (error) {
            if (error.code === '23503') {
                setModal({ phase: 'confirm_deactivate', service, errorMsg: error.message });
            } else {
                setModal({ phase: 'error', message: error.message });
            }
            return;
        }

        deleteService(service.id);
        setModal(null);
    };

    const handleConfirmDeactivate = async () => {
        if (!modal || modal.phase !== 'confirm_deactivate') return;
        const { service } = modal;
        setIsProcessing(true);

        const { error } = await supabase
            .from('services')
            .update({ is_active: false })
            .eq('id', service.id);

        setIsProcessing(false);

        if (error) {
            setModal({ phase: 'error', message: error.message });
            return;
        }

        updateService(service.id, { is_active: false });
        setModal(null);
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            <ConfigTabs />
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Configuración de Servicios</h1>
                    <p className="text-gray-500">Gestiona los servicios del casal (comedor, acogida, etc.)</p>
                </div>
                <Link to="/admin/config/services/new" className="btn-primary inline-flex items-center gap-2">
                    <Plus className="w-5 h-5" />
                    Nuevo Servicio
                </Link>
            </div>

            {/* Search */}
            <div className="card">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar servicio..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="input pl-10"
                    />
                </div>
            </div>

            {/* Services List */}
            <div className="card overflow-hidden overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                        <tr className="border-b border-gray-100 bg-gray-50">
                            <th className="p-4 font-semibold text-gray-600">Servicio</th>
                            <th className="p-4 font-semibold text-gray-600">Código</th>
                            <th className="p-4 font-semibold text-gray-600">Horario</th>
                            <th className="p-4 font-semibold text-gray-600">Precio Día</th>
                            <th className="p-4 font-semibold text-gray-600">Estado</th>
                            <th className="p-4 font-semibold text-gray-600 text-right">Acciones</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                        {filteredServices.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="p-8 text-center text-gray-500">
                                    No hay servicios registrados.
                                </td>
                            </tr>
                        ) : (
                            filteredServices.map(service => (
                                <tr key={service.id} className="hover:bg-gray-50 transition-colors">
                                    <td className="p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
                                                <Coffee className="w-5 h-5" />
                                            </div>
                                            <div>
                                                <div className="font-medium text-gray-900">{service.name}</div>
                                                <div className="text-sm text-gray-500 truncate max-w-[200px]">{service.description}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <span className="font-mono text-sm bg-gray-100 px-2 py-1 rounded">
                                            {service.code}
                                        </span>
                                    </td>
                                    <td className="p-4">
                                        {(service.time_start && service.time_end) ? (
                                            <div className="flex items-center gap-1.5 text-sm text-gray-600">
                                                <Clock className="w-4 h-4 text-gray-400" />
                                                {service.time_start.slice(0, 5)} - {service.time_end.slice(0, 5)}
                                            </div>
                                        ) : (
                                            <span className="text-gray-400 text-sm">-</span>
                                        )}
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-1 font-medium text-gray-900">
                                            {service.price_per_day.toFixed(2)}
                                            <Euro className="w-3 h-3 text-gray-400" />
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${service.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                                            {service.is_active ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                                            {service.is_active ? 'Activo' : 'Inactivo'}
                                        </div>
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <Link
                                                to={`/admin/config/services/${service.id}`}
                                                className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                            >
                                                <Edit className="w-4 h-4" />
                                            </Link>
                                            <button
                                                onClick={() => openDeleteConfirm(service)}
                                                className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Portal de padres */}
            <div className="card">
                <h2 className="font-semibold text-gray-900 mb-1 flex items-center gap-2">
                    <Globe className="w-5 h-5 text-gray-500" />
                    Portal de padres
                </h2>
                <p className="text-sm text-gray-500 mb-4">Activa o desactiva funciones del portal familiar. Los cambios se aplican en tiempo real para todos los padres.</p>

                {portalError && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-800 text-sm">
                        <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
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

            {/* Modals */}
            {modal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md">

                        {/* Confirm delete */}
                        {modal.phase === 'confirm_delete' && (
                            <>
                                <div className="flex items-start justify-between p-6 border-b border-gray-100">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                                            <Trash2 className="w-5 h-5 text-red-600" />
                                        </div>
                                        <div>
                                            <h2 className="text-lg font-semibold text-gray-900">Eliminar servicio</h2>
                                            <p className="text-sm text-gray-500">{modal.service.name}</p>
                                        </div>
                                    </div>
                                    <button onClick={() => setModal(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded">
                                        <X className="w-5 h-5" />
                                    </button>
                                </div>
                                <div className="p-6">
                                    <p className="text-gray-600">¿Estás seguro de que quieres eliminar este servicio? Esta acción no se puede deshacer.</p>
                                </div>
                                <div className="flex justify-end gap-3 px-6 pb-6">
                                    <button onClick={() => setModal(null)} className="btn-secondary">Cancelar</button>
                                    <button onClick={handleConfirmDelete} disabled={isProcessing} className="btn-danger flex items-center gap-2 disabled:opacity-50">
                                        {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                        Eliminar
                                    </button>
                                </div>
                            </>
                        )}

                        {/* Confirm deactivate (FK violation) */}
                        {modal.phase === 'confirm_deactivate' && (
                            <>
                                <div className="flex items-start justify-between p-6 border-b border-gray-100">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center">
                                            <AlertTriangle className="w-5 h-5 text-amber-600" />
                                        </div>
                                        <div>
                                            <h2 className="text-lg font-semibold text-gray-900">No se puede eliminar</h2>
                                            <p className="text-sm text-gray-500">{modal.service.name}</p>
                                        </div>
                                    </div>
                                    <button onClick={() => setModal(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded">
                                        <X className="w-5 h-5" />
                                    </button>
                                </div>
                                <div className="p-6 space-y-3">
                                    <p className="text-gray-600">Este servicio tiene registros de asistencia vinculados y no puede eliminarse.</p>
                                    <p className="text-gray-600">¿Quieres <strong>desactivarlo</strong> en su lugar? Dejará de aparecer como opción pero se conservarán los datos históricos.</p>
                                </div>
                                <div className="flex justify-end gap-3 px-6 pb-6">
                                    <button onClick={() => setModal(null)} className="btn-secondary">Cancelar</button>
                                    <button onClick={handleConfirmDeactivate} disabled={isProcessing} className="btn-primary flex items-center gap-2 disabled:opacity-50">
                                        {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                                        Desactivar
                                    </button>
                                </div>
                            </>
                        )}

                        {/* Generic error */}
                        {modal.phase === 'error' && (
                            <>
                                <div className="flex items-start justify-between p-6 border-b border-gray-100">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                                            <AlertTriangle className="w-5 h-5 text-red-600" />
                                        </div>
                                        <h2 className="text-lg font-semibold text-gray-900">Error</h2>
                                    </div>
                                    <button onClick={() => setModal(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded">
                                        <X className="w-5 h-5" />
                                    </button>
                                </div>
                                <div className="p-6">
                                    <p className="text-gray-600">{modal.message}</p>
                                </div>
                                <div className="flex justify-end px-6 pb-6">
                                    <button onClick={() => setModal(null)} className="btn-secondary">Cerrar</button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
