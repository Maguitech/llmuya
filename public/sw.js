// CampManager Service Worker — handles push notifications

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(clients.claim());
});

// ── Push received ─────────────────────────────────────────────────────────────
self.addEventListener('push', (event) => {
    if (!event.data) return;

    let payload;
    try {
        payload = event.data.json();
    } catch {
        payload = { title: 'CampManager', body: event.data.text() };
    }

    const { title, body, icon, badge, action_url, tag, data } = payload;

    event.waitUntil(
        self.registration.showNotification(title || 'CampManager', {
            body: body || '',
            icon: icon || '/icon-192.png',
            badge: badge || '/icon-72.png',
            tag: tag || 'campmanager',
            renotify: true,
            data: { action_url: action_url || '/', ...data },
            actions: action_url
                ? [{ action: 'open', title: 'Ver' }]
                : [],
        })
    );
});

// ── Notification clicked ──────────────────────────────────────────────────────
self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    const actionUrl = event.notification.data?.action_url || '/';

    event.waitUntil(
        clients
            .matchAll({ type: 'window', includeUncontrolled: true })
            .then((clientList) => {
                // If the app is already open in a tab, focus it and navigate
                for (const client of clientList) {
                    if ('navigate' in client && 'focus' in client) {
                        client.focus();
                        client.navigate(actionUrl);
                        return;
                    }
                }
                // Otherwise open a new tab
                if (clients.openWindow) {
                    return clients.openWindow(actionUrl);
                }
            })
    );
});
