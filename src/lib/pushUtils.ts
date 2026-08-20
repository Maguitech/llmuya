/**
 * pushUtils.ts
 * Helper to call the send-push Edge Function from the frontend.
 * Non-blocking — errors are caught and logged, never thrown.
 */
import { supabase } from './supabase';

const PUSH_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push`;

export type PushTarget =
    | { type: 'user'; user_id: string }
    | { type: 'users'; user_ids: string[] }
    | { type: 'role'; role: string }
    | { type: 'roles'; roles: string[] }
    | { type: 'camp_staff'; camp_id: string }
    | { type: 'camp_monitors'; camp_id: string }
    | { type: 'group_monitors'; group_id: string }
    | { type: 'child_parents'; child_id: string }
    | { type: 'family'; family_id: string }
    | { type: 'org_all' };

export interface SendPushOptions {
    organization_id: string;
    target: PushTarget;
    title: string;
    body: string;
    action_url?: string;
    tag?: string;
    related_child_id?: string;
    related_incident_id?: string;
    related_communication_id?: string;
    related_alert_id?: string;
}

/**
 * Fires a push notification via the send-push Edge Function.
 * Uses the current user's session JWT as auth.
 * Never throws — failures are logged to console only.
 */
export async function sendPush(options: SendPushOptions): Promise<void> {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;

        const res = await fetch(PUSH_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${session.access_token}`,
            },
            body: JSON.stringify(options),
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            console.warn('[Push] Edge Function error:', err);
        }
    } catch (err) {
        console.warn('[Push] sendPush failed (non-blocking):', err);
    }
}
