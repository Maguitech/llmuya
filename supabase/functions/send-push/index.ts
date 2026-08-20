/**
 * send-push — Edge Function
 *
 * Sends Web Push notifications to one or more targets and records them
 * in the `notifications` table.
 *
 * Target types:
 *   { type: 'user',           user_id: string }
 *   { type: 'users',          user_ids: string[] }
 *   { type: 'role',           role: string }
 *   { type: 'roles',          roles: string[] }
 *   { type: 'camp_staff',     camp_id: string }          — all staff in a camp
 *   { type: 'camp_monitors',  camp_id: string }          — monitors only in a camp
 *   { type: 'group_monitors', group_id: string }         — monitors of a specific group
 *   { type: 'child_parents',  child_id: string }         — parents linked to a child
 *   { type: 'family',         family_id: string }        — one family's portal user
 *   { type: 'org_all' }                                  — everyone in the org
 *
 * Body:
 *   organization_id  string (required)
 *   target           NotificationTarget (required)
 *   title            string (required)
 *   body             string (required)
 *   action_url       string (optional) — where to navigate on click
 *   icon             string (optional) — icon URL
 *   tag              string (optional) — replaces existing notification with same tag
 *   related_child_id     uuid (optional)
 *   related_alert_id     uuid (optional)
 *   related_incident_id  uuid (optional)
 *   related_communication_id uuid (optional)
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

// ── Target resolution ─────────────────────────────────────────────────────────

type NotificationTarget =
    | { type: 'user'; user_id: string }
    | { type: 'users'; user_ids: string[] }
    | { type: 'role'; role: string }
    | { type: 'roles'; roles: string[] }
    | { type: 'camp_staff'; camp_id: string }
    | { type: 'camp_monitors'; camp_id: string }
    | { type: 'group_monitors'; group_id: string }
    | { type: 'child_parents'; child_id: string }
    | { type: 'family'; family_id: string }
    | { type: 'org_all' }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveTargetToUserIds(admin: any, target: NotificationTarget, orgId: string): Promise<string[]> {
    switch (target.type) {
        case 'user':
            return [target.user_id]

        case 'users':
            return target.user_ids

        case 'role': {
            const { data } = await admin
                .from('profiles')
                .select('id')
                .eq('role', target.role)
                .eq('organization_id', orgId)
                .eq('is_active', true)
            return (data ?? []).map((p: { id: string }) => p.id)
        }

        case 'roles': {
            const { data } = await admin
                .from('profiles')
                .select('id')
                .in('role', target.roles)
                .eq('organization_id', orgId)
                .eq('is_active', true)
            return (data ?? []).map((p: { id: string }) => p.id)
        }

        case 'camp_staff': {
            // groups in camp → staff_assignments → staff.user_id
            const { data: groups } = await admin
                .from('groups')
                .select('id')
                .eq('camp_id', target.camp_id)

            const groupIds = (groups ?? []).map((g: { id: string }) => g.id)
            if (groupIds.length === 0) return []

            const { data: assignments } = await admin
                .from('staff_assignments')
                .select('staff_id')
                .in('group_id', groupIds)

            const staffIds = [...new Set((assignments ?? []).map((a: { staff_id: string }) => a.staff_id))]
            if (staffIds.length === 0) return []

            const { data: staffMembers } = await admin
                .from('staff')
                .select('user_id')
                .in('id', staffIds)
                .not('user_id', 'is', null)

            return [...new Set((staffMembers ?? []).map((s: { user_id: string }) => s.user_id))]
        }

        case 'camp_monitors': {
            const { data: groups } = await admin
                .from('groups')
                .select('id')
                .eq('camp_id', target.camp_id)

            const groupIds = (groups ?? []).map((g: { id: string }) => g.id)
            if (groupIds.length === 0) return []

            const { data: assignments } = await admin
                .from('staff_assignments')
                .select('staff_id')
                .in('group_id', groupIds)

            const staffIds = [...new Set((assignments ?? []).map((a: { staff_id: string }) => a.staff_id))]
            if (staffIds.length === 0) return []

            const { data: staffMembers } = await admin
                .from('staff')
                .select('user_id')
                .in('id', staffIds)
                .eq('role', 'monitor')
                .not('user_id', 'is', null)

            return [...new Set((staffMembers ?? []).map((s: { user_id: string }) => s.user_id))]
        }

        case 'group_monitors': {
            const { data: assignments } = await admin
                .from('staff_assignments')
                .select('staff_id')
                .eq('group_id', target.group_id)

            const staffIds = [...new Set((assignments ?? []).map((a: { staff_id: string }) => a.staff_id))]
            if (staffIds.length === 0) return []

            const { data: staffMembers } = await admin
                .from('staff')
                .select('user_id')
                .in('id', staffIds)
                .eq('role', 'monitor')
                .not('user_id', 'is', null)

            return [...new Set((staffMembers ?? []).map((s: { user_id: string }) => s.user_id))]
        }

        case 'child_parents': {
            const { data: links } = await admin
                .from('children_families')
                .select('family_id')
                .eq('child_id', target.child_id)

            const familyIds = (links ?? []).map((l: { family_id: string }) => l.family_id)
            if (familyIds.length === 0) return []

            const { data: families } = await admin
                .from('families')
                .select('user_id')
                .in('id', familyIds)
                .not('user_id', 'is', null)

            return (families ?? []).map((f: { user_id: string }) => f.user_id)
        }

        case 'family': {
            const { data } = await admin
                .from('families')
                .select('user_id')
                .eq('id', target.family_id)
                .single()
            return data?.user_id ? [data.user_id] : []
        }

        case 'org_all': {
            const { data } = await admin
                .from('profiles')
                .select('id')
                .eq('organization_id', orgId)
                .eq('is_active', true)
            return (data ?? []).map((p: { id: string }) => p.id)
        }

        default:
            return []
    }
}

// ── Main handler ──────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

    try {
        // Admin client — bypasses RLS
        const admin = createClient(
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
            { auth: { autoRefreshToken: false, persistSession: false } }
        )

        // ── Auth: accept Bearer JWT (admin user) or X-Api-Key (automation) ──
        const authHeader = req.headers.get('Authorization')
        const apiKey = req.headers.get('X-Api-Key')

        if (authHeader?.startsWith('Bearer ')) {
            const token = authHeader.replace('Bearer ', '')
            const { data: { user }, error } = await admin.auth.getUser(token)
            if (error || !user) throw new Error('No autorizado')

            const { data: profile } = await admin
                .from('profiles')
                .select('role')
                .eq('id', user.id)
                .single()

            const allowedRoles = ['super_admin', 'admin', 'coordinator', 'monitor']
            if (!profile || !allowedRoles.includes(profile.role)) {
                throw new Error('Permisos insuficientes')
            }
        } else if (apiKey) {
            const validKey = Deno.env.get('INVITE_API_KEY')
            if (!validKey || apiKey !== validKey) throw new Error('API key inválida')
        } else {
            throw new Error('No autorizado')
        }

        // ── Parse body ────────────────────────────────────────────────────────
        const body = await req.json()
        const {
            organization_id,
            target,
            title,
            body: notifBody,
            action_url,
            icon,
            tag,
            related_child_id,
            related_alert_id,
            related_incident_id,
            related_communication_id,
        } = body

        if (!organization_id) throw new Error('organization_id es obligatorio')
        if (!target) throw new Error('target es obligatorio')
        if (!title) throw new Error('title es obligatorio')
        if (!notifBody) throw new Error('body es obligatorio')

        // ── Configure VAPID ───────────────────────────────────────────────────
        const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')
        const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')
        const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@campmanager.app'

        if (!vapidPublicKey || !vapidPrivateKey) throw new Error('VAPID keys no configuradas')

        webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

        // ── Resolve target → user_ids ─────────────────────────────────────────
        const userIds = await resolveTargetToUserIds(admin, target, organization_id)
        if (userIds.length === 0) {
            return jsonResponse({ success: true, sent: 0, message: 'Sin destinatarios' })
        }

        // ── Get push subscriptions (only users with push enabled) ─────────────
        const { data: profiles } = await admin
            .from('profiles')
            .select('id, notification_preferences')
            .in('id', userIds)

        const pushEnabledUserIds = (profiles ?? [])
            .filter((p: { notification_preferences: { push?: boolean } }) =>
                p.notification_preferences?.push !== false  // default to enabled
            )
            .map((p: { id: string }) => p.id)

        if (pushEnabledUserIds.length === 0) {
            return jsonResponse({ success: true, sent: 0, message: 'Todos los destinatarios tienen push desactivado' })
        }

        const { data: subscriptions } = await admin
            .from('push_subscriptions')
            .select('id, user_id, endpoint, p256dh_key, auth_key')
            .in('user_id', pushEnabledUserIds)

        if (!subscriptions || subscriptions.length === 0) {
            return jsonResponse({ success: true, sent: 0, message: 'Sin suscripciones push registradas' })
        }

        // ── Send push to each subscription ────────────────────────────────────
        const pushPayload = JSON.stringify({
            title,
            body: notifBody,
            icon: icon || '/icon-192.png',
            badge: '/icon-72.png',
            action_url: action_url || '/',
            tag: tag || 'campmanager',
        })

        const expiredEndpoints: string[] = []
        let sentCount = 0

        await Promise.allSettled(
            subscriptions.map(async (sub: { id: string; user_id: string; endpoint: string; p256dh_key: string; auth_key: string }) => {
                try {
                    await webpush.sendNotification(
                        {
                            endpoint: sub.endpoint,
                            keys: { p256dh: sub.p256dh_key, auth: sub.auth_key },
                        },
                        pushPayload
                    )
                    sentCount++
                } catch (err: unknown) {
                    // 410 Gone = subscription expired, clean it up
                    const status = (err as { statusCode?: number })?.statusCode
                    if (status === 410 || status === 404) {
                        expiredEndpoints.push(sub.endpoint)
                    } else {
                        console.error(`Push failed for ${sub.endpoint}:`, err)
                    }
                }
            })
        )

        // Remove expired subscriptions
        if (expiredEndpoints.length > 0) {
            await admin
                .from('push_subscriptions')
                .delete()
                .in('endpoint', expiredEndpoints)
        }

        // ── Record notifications in the notifications table ───────────────────
        const notificationRows = userIds.map((userId: string) => ({
            organization_id,
            user_id: userId,
            channel: 'push',
            title,
            body: notifBody,
            action_url: action_url || null,
            related_child_id: related_child_id || null,
            related_alert_id: related_alert_id || null,
            related_incident_id: related_incident_id || null,
            related_communication_id: related_communication_id || null,
            status: 'sent',
            sent_at: new Date().toISOString(),
        }))

        await admin.from('notifications').insert(notificationRows)

        return jsonResponse({
            success: true,
            sent: sentCount,
            total_recipients: userIds.length,
            expired_removed: expiredEndpoints.length,
        })
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Error desconocido'
        return jsonResponse({ success: false, error: message }, 400)
    }
})
