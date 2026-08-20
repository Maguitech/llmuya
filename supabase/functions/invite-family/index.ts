// Supabase Edge Function: invite-family
//
// Invita a una familia al portal tras aprobar su solicitud de inscripción.
//
// Crea (o reutiliza) el usuario de Supabase Auth, le pone el rol `parent`,
// lo vincula a su fila de `families` y le manda el correo de bienvenida con el
// enlace para establecer contraseña.
//
// Va en Edge Function y no en el cliente porque necesita la service role key
// para crear usuarios y generar el enlace de invitación. Esa clave no puede
// salir al navegador bajo ningún concepto.
//
// Secrets: RESEND_API_KEY, EMAIL_FROM_DEFAULT, EMAIL_FROM_NAME, EMAIL_DOMAIN,
//          EMAIL_REPLY_TO, PORTAL_URL (opcional, por defecto https://llumya.es)
//
// Body: { family_id }  |  { enrollment_request_id }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail, mailProvider } from '../_shared/mailer.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ADMIN_ROLES = ['super_admin', 'admin', 'coordinator']

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

function welcomeEmail(name: string, link: string, portal: string) {
    const safe = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return `<!doctype html>
<html lang="ca"><body style="margin:0;background:#e4ddd3;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1f2937">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="background:#1e3a5f;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0">
      <span style="font-size:22px;font-weight:700">Llumya</span>
    </div>
    <div style="background:#fff;padding:28px 24px;border-radius:0 0 12px 12px">
      <h1 style="margin:0 0 14px;font-size:21px;color:#1e3a5f">Benvinguts a Llumya</h1>
      <p style="line-height:1.6;margin:0 0 14px">Hola ${safe(name)},</p>
      <p style="line-height:1.6;margin:0 0 14px">
        Ja hem confirmat la inscripció. Us hem obert un accés al portal de famílies,
        on podreu consultar les activitats dels vostres infants, la seva assistència
        i els rebuts.
      </p>
      <p style="line-height:1.6;margin:0 0 22px">
        Per començar, només cal que creeu la vostra contrasenya:
      </p>
      <p style="margin:0 0 24px">
        <a href="${link}" style="display:inline-block;background:#1e3a5f;color:#fff;
           padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:600">
          Crear la meva contrasenya
        </a>
      </p>
      <p style="line-height:1.6;margin:0 0 8px;font-size:13px;color:#6b7280">
        Si el botó no funciona, copieu aquest enllaç al navegador:<br>
        <span style="word-break:break-all">${link}</span>
      </p>
      <p style="line-height:1.6;margin:18px 0 0;font-size:13px;color:#6b7280">
        L'enllaç caduca en 24 hores. Un cop creada la contrasenya, hi podreu entrar
        sempre des de <a href="${portal}" style="color:#3aa8a0">${portal}</a>.
      </p>
    </div>
    <p style="text-align:center;color:#6b7280;font-size:12px;margin:20px 0 0">
      On cada infant descobreix la seva llum.
    </p>
  </div>
</body></html>`
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)

    const supabaseAdmin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
    )

    try {
        // ─── Solo administradores ───────────────────────────────────────────
        const authHeader = req.headers.get('Authorization')
        if (!authHeader?.startsWith('Bearer ')) throw new Error('No autorizado')

        const {
            data: { user: caller },
            error: authError,
        } = await supabaseAdmin.auth.getUser(authHeader.replace('Bearer ', ''))
        if (authError || !caller) throw new Error('No autorizado')

        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('role, organization_id')
            .eq('id', caller.id)
            .single()
        if (!profile || !ADMIN_ROLES.includes(profile.role)) {
            throw new Error('Permisos insuficientes')
        }

        // ─── Familia a invitar ──────────────────────────────────────────────
        const body = await req.json()
        let familyId: string | null = body.family_id ?? null

        if (!familyId && body.enrollment_request_id) {
            const { data: reqRow } = await supabaseAdmin
                .from('enrollment_requests')
                .select('family_id')
                .eq('id', body.enrollment_request_id)
                .single()
            familyId = reqRow?.family_id ?? null
        }
        if (!familyId) throw new Error('Falta family_id (o una solicitud ya convertida)')

        const { data: family, error: famError } = await supabaseAdmin
            .from('families')
            .select('id, primary_contact_name, email, user_id, organization_id')
            .eq('id', familyId)
            .single()
        if (famError || !family) throw new Error('Familia no encontrada')
        if (family.organization_id !== profile.organization_id) {
            throw new Error('Familia de otra organización')
        }
        if (!family.email) throw new Error('Esta familia no tiene correo electrónico')
        if (family.user_id) {
            return json({
                success: true,
                already_invited: true,
                message: 'Esta familia ya tiene acceso al portal',
            })
        }

        const portal = Deno.env.get('PORTAL_URL') ?? 'https://llumya.es'
        const email = String(family.email).trim().toLowerCase()

        // ─── Usuario de Auth ────────────────────────────────────────────────
        // Puede existir ya si la familia se apuntó antes con otro hijo.
        const { data: list } = await supabaseAdmin.auth.admin.listUsers()
        let authUser = list?.users?.find((u) => u.email?.toLowerCase() === email) ?? null

        if (!authUser) {
            const { data: created, error: createError } =
                await supabaseAdmin.auth.admin.createUser({
                    email,
                    email_confirm: false,
                    user_metadata: {
                        full_name: family.primary_contact_name,
                        role: 'parent',
                        organization_id: family.organization_id,
                    },
                })
            if (createError) throw new Error(`No se pudo crear el usuario: ${createError.message}`)
            authUser = created.user
        }
        if (!authUser) throw new Error('No se pudo obtener el usuario')

        // El trigger handle_new_user crea el perfil, pero el rol lo fijamos
        // aquí para no depender de que los metadatos vinieran bien.
        await supabaseAdmin.from('profiles').upsert(
            {
                id: authUser.id,
                email,
                full_name: family.primary_contact_name,
                role: 'parent',
                organization_id: family.organization_id,
                language: 'ca',
            },
            { onConflict: 'id' }
        )

        await supabaseAdmin
            .from('families')
            .update({ user_id: authUser.id, portal_access_enabled: true })
            .eq('id', family.id)

        // ─── Enlace de invitación ───────────────────────────────────────────
        const { data: linkData, error: linkError } =
            await supabaseAdmin.auth.admin.generateLink({
                type: 'recovery',
                email,
                options: { redirectTo: `${portal}/accept-invite` },
            })
        if (linkError) throw new Error(`No se pudo generar el enlace: ${linkError.message}`)
        const link = linkData?.properties?.action_link
        if (!link) throw new Error('El enlace de invitación llegó vacío')

        // ─── Correo ─────────────────────────────────────────────────────────
        // El acceso ya está creado a estas alturas. Si el correo no sale, se
        // devuelve el enlace para que el administrador lo pase a mano: es
        // preferible eso a dejar la familia sin acceso.
        const subject = 'Benvinguts al portal de famílies de Llumya'

        if (!mailProvider()) {
            return json({
                success: true,
                email_sent: false,
                invite_link: link,
                message:
                    'Acceso creado, pero el correo no está configurado ' +
                    '(falta RESEND_API_KEY o los datos de SMTP)',
            })
        }

        const fromAddr = Deno.env.get('EMAIL_FROM_DEFAULT') ?? 'info@llumya.es'

        try {
            const result = await sendMail({
                to: [email],
                subject,
                html: welcomeEmail(family.primary_contact_name, link, portal),
                replyTo: Deno.env.get('EMAIL_REPLY_TO') ?? undefined,
            })

            await supabaseAdmin.from('email_log').insert({
                organization_id: family.organization_id,
                from_address: fromAddr,
                to_addresses: [email],
                subject,
                source: 'app',
                provider: result.provider,
                provider_message_id: result.messageId,
                status: 'sent',
                sent_by: caller.id,
            })

            return json({ success: true, email_sent: true, email, provider: result.provider })
        } catch (mailErr) {
            const msg = mailErr instanceof Error ? mailErr.message : 'Error de envío'
            await supabaseAdmin.from('email_log').insert({
                organization_id: family.organization_id,
                from_address: fromAddr,
                to_addresses: [email],
                subject,
                source: 'app',
                provider: mailProvider(),
                status: 'failed',
                error: msg,
                sent_by: caller.id,
            })
            return json({
                success: true,
                email_sent: false,
                invite_link: link,
                message: `Acceso creado, pero el correo falló: ${msg}`,
            })
        }
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Error desconocido'
        return json({ success: false, error: message }, 400)
    }
})
