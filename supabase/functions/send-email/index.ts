// Supabase Edge Function: send-email
//
// Envía correo transaccional y masivo, y registra todo en email_log.
// El proveedor lo decide la configuración (ver _shared/mailer.ts): Resend si
// hay clave, y si no el SMTP de Hostinger. Cambiar de uno a otro no toca código.
//
// Autenticación (dos modos):
//   - Authorization: Bearer <jwt>  → el usuario debe ser admin/coordinator/super_admin
//   - X-Api-Key: <EMAIL_API_KEY>   → para automatizaciones externas (n8n, cron)
//
// Secrets (ver supabase/functions/.env.example):
//   EMAIL_FROM_DEFAULT, EMAIL_FROM_NAME, EMAIL_DOMAIN, EMAIL_REPLY_TO
//   y, según proveedor: RESEND_API_KEY  o  SMTP_HOST / SMTP_USER / SMTP_PASSWORD
//
// Body: { to|bcc, subject, html|text, from?, fromName?, cc?, replyTo?, organization_id? }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail, mailProvider, resolveFrom } from '../_shared/mailer.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers':
        'authorization, x-client-info, apikey, content-type, x-api-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ADMIN_ROLES = ['super_admin', 'admin', 'coordinator']

/**
 * Tope de destinatarios por llamada. Los buzones compartidos de Hostinger
 * cortan los envíos grandes, así que con SMTP se es más conservador.
 */
const maxRecipients = () => (mailProvider() === 'smtp' ? 20 : 50)

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

function asArray(v: unknown): string[] {
    if (!v) return []
    return (Array.isArray(v) ? v : [v]).map(String).map((s) => s.trim()).filter(Boolean)
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)

    if (!mailProvider()) {
        return json(
            {
                success: false,
                error:
                    'Correo sin configurar. Define RESEND_API_KEY, o bien SMTP_HOST, ' +
                    'SMTP_USER y SMTP_PASSWORD con: ' +
                    'supabase secrets set --env-file supabase/functions/.env',
            },
            500
        )
    }

    const supabaseAdmin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
    )

    let callerUserId: string | null = null
    let callerOrg: string | null = null
    let source = 'app'

    try {
        // ─── Autenticación ──────────────────────────────────────────────────
        const authHeader = req.headers.get('Authorization')
        const apiKey = req.headers.get('X-Api-Key')

        if (apiKey) {
            const valid = Deno.env.get('EMAIL_API_KEY')
            if (!valid || apiKey !== valid) throw new Error('API key inválida')
            source = 'automation'
        } else if (authHeader?.startsWith('Bearer ')) {
            const token = authHeader.replace('Bearer ', '')
            const {
                data: { user },
                error,
            } = await supabaseAdmin.auth.getUser(token)
            if (error || !user) throw new Error('No autorizado')

            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('role, organization_id')
                .eq('id', user.id)
                .single()

            if (!profile || !ADMIN_ROLES.includes(profile.role)) {
                throw new Error('Permisos insuficientes — se requiere admin o coordinator')
            }
            callerUserId = user.id
            callerOrg = profile.organization_id
        } else {
            throw new Error('No autorizado — incluye Authorization: Bearer <token> o X-Api-Key')
        }

        // ─── Validación del mensaje ─────────────────────────────────────────
        const body = await req.json()
        const to = asArray(body.to)
        const cc = asArray(body.cc)
        const bcc = asArray(body.bcc)
        const subject = String(body.subject ?? '').trim()
        const html = body.html ? String(body.html) : undefined
        const text = body.text ? String(body.text) : undefined

        if (callerOrg == null && body.organization_id) callerOrg = String(body.organization_id)

        if (to.length === 0 && bcc.length === 0) throw new Error('Falta el destinatario (to o bcc)')
        if (!subject) throw new Error('Falta el asunto (subject)')
        if (!html && !text) throw new Error('Falta el contenido (html o text)')

        const limit = maxRecipients()
        if (to.length + cc.length + bcc.length > limit) {
            throw new Error(
                `Máximo ${limit} destinatarios por envío con el proveedor actual ` +
                    `(${mailProvider()}). Trocea la lista en varias llamadas.`
            )
        }

        const from = resolveFrom({ to, subject, from: body.from, fromName: body.fromName })
        const recipients = to.length ? to : bcc
        const logRow = {
            organization_id: callerOrg,
            from_address: from.addr,
            to_addresses: recipients,
            subject,
            source,
            sent_by: callerUserId,
        }

        // ─── Envío ──────────────────────────────────────────────────────────
        try {
            const result = await sendMail({
                to,
                cc,
                bcc,
                subject,
                html,
                text,
                from: body.from ? String(body.from) : undefined,
                fromName: body.fromName ? String(body.fromName) : undefined,
                replyTo: body.replyTo
                    ? String(body.replyTo)
                    : (Deno.env.get('EMAIL_REPLY_TO') ?? undefined),
            })

            await supabaseAdmin.from('email_log').insert({
                ...logRow,
                status: 'sent',
                provider: result.provider,
                provider_message_id: result.messageId,
            })

            return json({
                success: true,
                provider: result.provider,
                id: result.messageId,
                sent_to: recipients,
                from: from.addr,
                subject,
            })
        } catch (sendErr) {
            const msg = sendErr instanceof Error ? sendErr.message : 'Error de envío'
            await supabaseAdmin.from('email_log').insert({
                ...logRow,
                status: 'failed',
                provider: mailProvider(),
                error: msg,
            })
            throw new Error('Error enviando: ' + msg)
        }
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Error desconocido'
        return json({ success: false, error: message }, 400)
    }
})
