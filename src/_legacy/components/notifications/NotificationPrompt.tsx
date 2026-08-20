import { useState, useEffect } from 'react';
import { Bell, BellOff, X, Loader2, AlertCircle } from 'lucide-react';
import { usePushNotifications } from '../../hooks/usePushNotifications';

const DISMISSED_KEY = 'campmanager_push_dismissed';
const DISMISSED_DAYS = 7;

export function NotificationPrompt() {
    const { isSupported, permission, isSubscribed, isLoading, error, subscribe } = usePushNotifications();
    const [isDismissed, setIsDismissed] = useState(true); // start hidden to avoid flash
    const [subscribeResult, setSubscribeResult] = useState<'idle' | 'success' | 'failed'>('idle');
    const [failMessage, setFailMessage] = useState<string>('');

    useEffect(() => {
        if (!isSupported) return;
        if (permission === 'denied') return;  // browser blocked, can't ask again
        if (isSubscribed) return;             // already subscribed (browser + DB)

        // Check if user dismissed recently
        const dismissed = localStorage.getItem(DISMISSED_KEY);
        if (dismissed) {
            const dismissedAt = new Date(dismissed).getTime();
            const expiry = DISMISSED_DAYS * 24 * 60 * 60 * 1000;
            if (Date.now() - dismissedAt < expiry) return;
        }

        setIsDismissed(false);
    }, [isSupported, permission, isSubscribed]);

    const handleEnable = async () => {
        setSubscribeResult('idle');
        setFailMessage('');
        const ok = await subscribe();
        if (ok) {
            setSubscribeResult('success');
            setTimeout(() => setIsDismissed(true), 2000);
        } else {
            setSubscribeResult('failed');
            setFailMessage(error ?? 'No se pudo activar. Inténtalo de nuevo.');
        }
    };

    const handleDismiss = () => {
        localStorage.setItem(DISMISSED_KEY, new Date().toISOString());
        setIsDismissed(true);
    };

    if (isDismissed || !isSupported || permission === 'denied' || isSubscribed) {
        return null;
    }

    return (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm px-4 animate-fadeIn">
            <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-4">
                {subscribeResult === 'success' ? (
                    <div className="flex items-center gap-3 text-green-700">
                        <Bell className="w-5 h-5 text-green-500 flex-shrink-0" />
                        <p className="text-sm font-medium">¡Notificaciones activadas!</p>
                    </div>
                ) : subscribeResult === 'failed' ? (
                    <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                        <div className="flex-1">
                            <p className="text-sm text-gray-700 font-medium">No se pudo activar</p>
                            <p className="text-xs text-gray-500 mt-0.5">
                                {failMessage}
                            </p>
                            <button
                                    onClick={handleEnable}
                                    disabled={isLoading}
                                    className="mt-2 text-xs text-blue-600 hover:text-blue-800 underline"
                                >
                                    Reintentar
                                </button>
                        </div>
                        <button onClick={handleDismiss} className="text-gray-400 hover:text-gray-600 flex-shrink-0">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                ) : permission === 'granted' ? (
                    // Permission granted but subscription not in DB — offer to re-register
                    <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-amber-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <BellOff className="w-5 h-5 text-amber-600" />
                        </div>
                        <div className="flex-1">
                            <p className="text-sm font-semibold text-gray-900">
                                Suscripción no registrada
                            </p>
                            <p className="text-xs text-gray-500 mt-0.5">
                                Tienes el permiso concedido pero la suscripción no está guardada en el servidor.
                            </p>
                            <div className="flex gap-2 mt-3">
                                <button
                                    onClick={handleEnable}
                                    disabled={isLoading}
                                    className="btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
                                >
                                    {isLoading ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Bell className="w-3.5 h-3.5" />
                                    )}
                                    Registrar
                                </button>
                                <button
                                    onClick={handleDismiss}
                                    className="btn-secondary text-xs px-3 py-1.5"
                                >
                                    Ahora no
                                </button>
                            </div>
                        </div>
                        <button onClick={handleDismiss} className="text-gray-300 hover:text-gray-500 flex-shrink-0">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                ) : (
                    <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-blue-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <Bell className="w-5 h-5 text-blue-600" />
                        </div>
                        <div className="flex-1">
                            <p className="text-sm font-semibold text-gray-900">
                                Activar notificaciones
                            </p>
                            <p className="text-xs text-gray-500 mt-0.5">
                                Recibe avisos de incidencias, mensajes y alertas aunque no tengas la app abierta.
                            </p>
                            <div className="flex gap-2 mt-3">
                                <button
                                    onClick={handleEnable}
                                    disabled={isLoading}
                                    className="btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
                                >
                                    {isLoading ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Bell className="w-3.5 h-3.5" />
                                    )}
                                    Activar
                                </button>
                                <button
                                    onClick={handleDismiss}
                                    className="btn-secondary text-xs px-3 py-1.5"
                                >
                                    Ahora no
                                </button>
                            </div>
                        </div>
                        <button onClick={handleDismiss} className="text-gray-300 hover:text-gray-500 flex-shrink-0">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
