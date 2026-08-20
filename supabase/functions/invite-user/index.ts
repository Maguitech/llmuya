import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const VALID_ROLES = [
    'super_admin', 'admin', 'coordinator', 'monitor',
    'kitchen_staff', 'driver', 'medical_staff', 'parent', 'viewer',
]

const CALLER_ADMIN_ROLES = ['super_admin', 'admin', 'coordinator']

function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

Deno.serve(async (req) => {
    // CORS preflight
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    if (req.method !== 'POST') {
        return jsonResponse({ success: false, error: 'Method not allowed' }, 405)
    }

    try {
        // Admin client — uses service role key, bypasses RLS
        const supabaseAdmin = createClient(
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
            { auth: { autoRefreshToken: false, persistSession: false } }
        )

        // ── Authentication ──────────────────────────────────────────────────
        const authHeader = req.headers.get('Authorization')
        const apiKey = req.headers.get('X-Api-Key')

        let callerOrgId: string | null = null
        let callerRole = 'viewer'

        if (authHeader?.startsWith('Bearer ')) {
            // Called from the frontend with the logged-in user's JWT
            const token = authHeader.replace('Bearer ', '')
            const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)
            if (error || !user) throw new Error('No autorizado')

            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('role, organization_id')
                .eq('id', user.id)
                .single()

            if (!profile || !CALLER_ADMIN_ROLES.includes(profile.role)) {
                throw new Error('Permisos insuficientes — se requiere admin, coordinator o super_admin')
            }
            callerOrgId = profile.organization_id
            callerRole = profile.role
        } else if (apiKey) {
            // Called from an external automation with a shared secret
            const validKey = Deno.env.get('INVITE_API_KEY')
            if (!validKey || apiKey !== validKey) throw new Error('API key inválida')
            callerRole = 'super_admin' // external automations have full org access
        } else {
            throw new Error('No autorizado — incluye Authorization: Bearer <token> o X-Api-Key')
        }

        // ── Parse request body ──────────────────────────────────────────────
        const body = await req.json()
        const {
            email,
            role,
            full_name,
            first_name,
            last_name,
            organization_id,
            phone,
            redirect_url,
            family_id,
        } = body

        if (!email) throw new Error('El campo email es obligatorio')
        if (!role) throw new Error('El campo role es obligatorio')
        if (!VALID_ROLES.includes(role)) {
            throw new Error(`Rol inválido: "${role}". Valores permitidos: ${VALID_ROLES.join(', ')}`)
        }

        // Non-super_admin callers can only invite to their own organization
        const targetOrgId =
            callerRole === 'super_admin' && organization_id
                ? organization_id
                : (callerOrgId ?? organization_id)

        if (!targetOrgId) throw new Error('organization_id es obligatorio')

        const computedFullName =
            full_name ||
            [first_name, last_name].filter(Boolean).join(' ') ||
            email.split('@')[0]

        const appUrl = Deno.env.get('APP_URL') || 'http://localhost:5173'
        const redirectTo = redirect_url || `${appUrl}/accept-invite`

        // ── Send invitation email ───────────────────────────────────────────
        // inviteUserByEmail creates the auth user + sends email with a set-password link
        const { data: inviteData, error: inviteError } =
            await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
                data: {
                    role,
                    organization_id: targetOrgId,
                    full_name: computedFullName,
                    first_name: first_name ?? null,
                    last_name: last_name ?? null,
                },
                redirectTo,
            })

        if (inviteError) throw new Error(`Auth invite error: ${inviteError.message} (status: ${inviteError.status})`)

        // ── Upsert profile row ──────────────────────────────────────────────
        // The profile may already exist if there was a DB trigger, or may not.
        // We upsert to ensure role + org are always correct.
        const { error: profileError } = await supabaseAdmin
            .from('profiles')
            .upsert(
                {
                    id: inviteData.user.id,
                    email,
                    role,
                    organization_id: targetOrgId,
                    full_name: computedFullName,
                    first_name: first_name ?? null,
                    last_name: last_name ?? null,
                    phone: phone ?? null,
                    is_active: true,
                },
                { onConflict: 'id' }
            )

        if (profileError) {
            // Log but don't fail — the invite email was already sent
            console.error('Profile upsert error:', profileError.message)
        }

        // ── Link parent to family ───────────────────────────────────────────
        // If a family_id was provided, mark the family as having portal access
        // and store the new user_id so the parent can see their children.
        if (family_id) {
            const { error: familyError } = await supabaseAdmin
                .from('families')
                .update({
                    user_id: inviteData.user.id,
                    portal_access_enabled: true,
                })
                .eq('id', family_id)

            if (familyError) {
                console.error('Family link error:', familyError.message)
            }
        }

        return jsonResponse({
            success: true,
            user_id: inviteData.user.id,
            email,
            role,
            organization_id: targetOrgId,
            family_id: family_id ?? null,
            message: `Invitación enviada a ${email}`,
        })
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Error desconocido'
        return jsonResponse({ success: false, error: message }, 400)
    }
})
