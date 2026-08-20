// Supabase Edge Function: invite-staff
//
// Da acceso a la aplicación a un miembro del equipo (monitor, coordinador o
// administrador): crea o reutiliza el usuario de Auth, le pone el rol que
// tenga su ficha en `staff`, los vincula y le envía el correo de bienvenida.
//
// Va en Edge Function porque necesita la service role key para crear usuarios
// y generar el enlace. Esa clave no puede salir al navegador.
//
// Body: { staff_id }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail, mailProvider } from '../_shared/mailer.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** Quién puede invitar. Un coordinador no debe poder crear administradores. */
const CAN_INVITE = ['super_admin', 'admin', 'coordinator']
/** Roles que se pueden asignar al invitado. */
const INVITABLE = ['admin', 'coordinator', 'monitor', 'kitchen_staff', 'driver']

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

const ROLE_LABEL: Record<string, string> = {
    admin: 'administrador',
    coordinator: 'coordinador',
    monitor: 'monitor',
    kitchen_staff: 'personal de cocina',
    driver: 'conductor',
}

function welcomeEmail(name: string, role: string, link: string, portal: string) {
    const safe = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return `<!doctype html>
<html lang="es"><body style="margin:0;background:#e4ddd3;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1f2937">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="background:#1e3a5f;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0">
      <span style="font-size:22px;font-weight:700">Llumya</span>
    </div>
    <div style="background:#fff;padding:28px 24px;border-radius:0 0 12px 12px">
      <h1 style="margin:0 0 14px;font-size:21px;color:#1e3a5f">Bienvenido al equipo</h1>
      <p style="line-height:1.6;margin:0 0 14px">Hola ${safe(name)},</p>
      <p style="line-height:1.6;margin:0 0 14px">
        Te hemos dado acceso a la aplicación de Llumya como
        <strong>${safe(ROLE_LABEL[role] ?? role)}</strong>. Desde ahí podrás
        pasar lista, consultar tus grupos y comunicarte con el equipo.
      </p>
      <p style="line-height:1.6;margin:0 0 22px">
        Para empezar, crea tu contraseña:
      </p>
      <p style="margin:0 0 24px">
        <a href="${link}" style="display:inline-block;background:#1e3a5f;color:#fff;
           padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:600">
          Crear mi contraseña
        </a>
      </p>
      <p style="line-height:1.6;margin:0 0 8px;font-size:13px;color:#6b7280">
        Si el botón no funciona, copia este enlace en el navegador:<br>
        <span style="word-break:break-all">${link}</span>
      </p>
      <p style="line-height:1.6;margin:18px 0 0;font-size:13px;color:#6b7280">
        El enlace caduca en 24 horas. Después podrás entrar siempre desde
        <a href="${portal}/login" style="color:#3aa8a0">${portal}/login</a>.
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
        // ─── Quién invita ───────────────────────────────────────────────────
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
        if (!profile || !CAN_INVITE.includes(profile.role)) {
            throw new Error('Permisos insuficientes')
        }

        // ─── A quién se invita ──────────────────────────────────────────────
        const body = await req.json()
        const staffId = body.staff_id
        if (!staffId) throw new Error('Falta staff_id')

        const { data: staff, error: staffError } = await supabaseAdmin
            .from('staff')
            .select('id, full_name, email, role, user_id, organization_id, is_active')
            .eq('id', staffId)
            .single()
        if (staffError || !staff) throw new Error('Miembro del equipo no encontrado')
        if (staff.organization_id !== profile.organization_id) {
            throw new Error('Pertenece a otra organización')
        }
        if (!staff.email) throw new Error('Esta persona no tiene correo electrónico')
        if (!staff.is_active) throw new Error('Esta persona está dada de baja')
        if (!INVITABLE.includes(staff.role)) {
            throw new Error(`No se puede invitar con el rol "${staff.role}"`)
        }
        // Un coordinador no puede crear administradores por encima de él.
        if (staff.role === 'admin' && profile.role === 'coordinator') {
            throw new Error('Un coordinador no puede dar de alta administradores')
        }
        if (staff.user_id) {
            return json({
                success: true,
                already_invited: true,
                message: 'Esta persona ya tiene acceso a la aplicación',
            })
        }

        const portal = Deno.env.get('PORTAL_URL') ?? 'https://llumya.es'
        const email = String(staff.email).trim().toLowerCase()

        // Puede existir ya: alguien que fue monitor y vuelve otro curso.
        const { data: list } = await supabaseAdmin.auth.admin.listUsers()
        let authUser = list?.users?.find((u) => u.email?.toLowerCase() === email) ?? null

        if (!authUser) {
            const { data: created, error: createError } =
                await supabaseAdmin.auth.admin.createUser({
                    email,
                    email_confirm: false,
                    user_metadata: {
                        full_name: staff.full_name,
                        role: staff.role,
                        organization_id: staff.organization_id,
                    },
                })
            if (createError) throw new Error(`No se pudo crear el usuario: ${createError.message}`)
            authUser = created.user
        }
        if (!authUser) throw new Error('No se pudo obtener el usuario')

        // El trigger crea el perfil, pero el rol se fija aquí para no depender
        // de que los metadatos llegaran bien.
        await supabaseAdmin.from('profiles').upsert(
            {
                id: authUser.id,
                email,
                full_name: staff.full_name,
                role: staff.role,
                organization_id: staff.organization_id,
                language: 'es',
            },
            { onConflict: 'id' }
        )

        await supabaseAdmin.from('staff').update({ user_id: authUser.id }).eq('id', staff.id)

        const { data: linkData, error: linkError } =
            await supabaseAdmin.auth.admin.generateLink({
                type: 'recovery',
                email,
                options: { redirectTo: `${portal}/accept-invite` },
            })
        if (linkError) throw new Error(`No se pudo generar el enlace: ${linkError.message}`)
        const link = linkData?.properties?.action_link
        if (!link) throw new Error('El enlace de invitación llegó vacío')

        // El acceso ya está creado. Si el correo falla se devuelve el enlace,
        // que es preferible a dejar a la persona sin poder entrar.
        const subject = 'Acceso a la aplicación de Llumya'

        if (!mailProvider()) {
            return json({
                success: true,
                email_sent: false,
                invite_link: link,
                message: 'Acceso creado, pero el correo no está configurado',
            })
        }

        const fromAddr = Deno.env.get('EMAIL_FROM_DEFAULT') ?? 'info@llumya.es'

        try {
            const result = await sendMail({
                to: [email],
                subject,
                html: welcomeEmail(staff.full_name, staff.role, link, portal),
            })

            await supabaseAdmin.from('email_log').insert({
                organization_id: staff.organization_id,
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
                organization_id: staff.organization_id,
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
