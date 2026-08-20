import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string;

// Converts VAPID public key from base64url to Uint8Array (required by PushManager)
function urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export type PushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function usePushNotifications() {
    const { user } = useAuth();
    const [permission, setPermission] = useState<PushPermission>('unsupported');
    const [isSubscribed, setIsSubscribed] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isSupported =
        typeof window !== 'undefined' &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window;

    // Check current state on mount
    useEffect(() => {
        if (!isSupported) return;
        setPermission(Notification.permission as PushPermission);

        navigator.serviceWorker.ready.then((registration) => {
            registration.pushManager.getSubscription().then((sub) => {
                setIsSubscribed(!!sub);
            });
        });
    }, [isSupported]);

    // Register service worker and subscribe to push
    const subscribe = async (): Promise<boolean> => {
        setError(null);

        if (!isSupported) {
            setError('Tu navegador no soporta notificaciones push.');
            return false;
        }
        if (!VAPID_PUBLIC_KEY) {
            setError('Clave VAPID no configurada (VITE_VAPID_PUBLIC_KEY).');
            console.error('[Push] VITE_VAPID_PUBLIC_KEY is not set in .env');
            return false;
        }
        if (!user?.organization_id) {
            setError('No se encontró la organización del usuario.');
            return false;
        }

        setIsLoading(true);
        try {
            // Register SW if not already registered
            const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
            await navigator.serviceWorker.ready;

            // Request notification permission
            const result = await Notification.requestPermission();
            setPermission(result as PushPermission);
            if (result !== 'granted') {
                setError('El usuario denegó el permiso de notificaciones.');
                return false;
            }

            // Subscribe to push
            let subscription: PushSubscription;
            try {
                subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as Uint8Array<ArrayBuffer>,
                });
            } catch (subErr) {
                const msg = subErr instanceof Error ? subErr.message : String(subErr);
                setError(`Error al suscribirse al servicio push: ${msg}`);
                console.error('[Push] pushManager.subscribe error:', subErr);
                return false;
            }

            const subscriptionJson = subscription.toJSON();
            const { endpoint, keys } = subscriptionJson;
            if (!endpoint || !keys?.p256dh || !keys?.auth) {
                setError('La suscripción push no contiene los datos necesarios.');
                return false;
            }

            // Save subscription to Supabase
            const { error: dbError } = await supabase
                .from('push_subscriptions')
                .upsert(
                    {
                        user_id: user.id,
                        organization_id: user.organization_id,
                        endpoint,
                        p256dh_key: keys.p256dh,
                        auth_key: keys.auth,
                        user_agent: navigator.userAgent,
                    },
                    { onConflict: 'endpoint' }
                );

            if (dbError) {
                setError(`Error al guardar en base de datos: ${dbError.message}`);
                console.error('[Push] Supabase upsert error:', dbError);
                return false;
            }

            setIsSubscribed(true);
            return true;
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            setError(`Error inesperado: ${msg}`);
            console.error('[Push] Subscribe error:', err);
            return false;
        } finally {
            setIsLoading(false);
        }
    };

    // Unsubscribe from push
    const unsubscribe = async (): Promise<void> => {
        if (!isSupported) return;
        setIsLoading(true);
        setError(null);
        try {
            const registration = await navigator.serviceWorker.ready;
            const subscription = await registration.pushManager.getSubscription();
            if (subscription) {
                const { endpoint } = subscription;
                await subscription.unsubscribe();
                await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
            }
            setIsSubscribed(false);
        } catch (err) {
            console.error('[Push] Unsubscribe error:', err);
        } finally {
            setIsLoading(false);
        }
    };

    return {
        isSupported,
        permission,
        isSubscribed,
        isLoading,
        error,
        subscribe,
        unsubscribe,
    };
}
