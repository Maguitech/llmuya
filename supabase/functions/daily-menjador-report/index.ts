// Supabase Edge Function: daily-menjador-report
// Sends the daily "menjador" (lunch) headcount per camp: children who have
// ARRIVED today (attendance present/late) AND have menjador contracted that day.
// One email per camp to the configured recipients, via SMTP (denomailer).
// Meant to run daily at 09:30 (Europe/Madrid) via pg_cron.
//
// Auth: X-Cron-Key (validated against Vault secret 'menjador_cron_key')
//       OR X-Api-Key: <EMAIL_API_KEY>
// Body (all optional): { date?: "YYYY-MM-DD", dry_run?: boolean }
//   - date:    override the report date (defaults to today in Europe/Madrid)
//   - dry_run: compute and return the payload WITHOUT sending emails (for testing)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key, x-cron-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Fixed recipients (both receive every camp's list)
const RECIPIENTS = ['elnasdepinotxo@gmail.com', 'info@maguitech.com']
// Single-tenant org id (Llumya) — used only for email_log
const ORG_ID = '5daacb5d-947b-420d-ad92-d1c9d6019fe2'

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

// Today's date as YYYY-MM-DD in Europe/Madrid
function todayMadrid(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date())
}

interface Row {
    camp_id: string
    camp_name: string
    group_name: string | null
    first_name: string
    last_name: string
    allergies: string | null
}

function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function buildHtml(campName: string, dateLabel: string, rows: Row[]): string {
    const total = rows.length

    // Breakdown by group
    const byGroup = new Map<string, number>()
    for (const r of rows) {
        const g = r.group_name ?? 'Sense grup'
        byGroup.set(g, (byGroup.get(g) ?? 0) + 1)
    }
    const groupRows = [...byGroup.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([g, n]) => `<tr><td style="padding:6px 12px;border-bottom:1px solid #eee">${esc(g)}</td><td style="padding:6px 12px;border-bottom:1px solid #eee;text-align:right;font-weight:600">${n}</td></tr>`)
        .join('')

    // Allergies
    const withAllergies = rows.filter(r => r.allergies)
    const allergyBlock = withAllergies.length === 0
        ? `<p style="margin:16px 0 0;color:#16a34a;font-weight:600">✓ Cap al·lèrgia registrada avui</p>`
        : `<div style="margin:16px 0 0">
             <p style="margin:0 0 6px;color:#b91c1c;font-weight:700">⚠ ${withAllergies.length} amb al·lèrgies</p>
             <table style="border-collapse:collapse;width:100%">
               ${withAllergies.map(r => `<tr>
                 <td style="padding:6px 12px;border-bottom:1px solid #fee2e2;color:#111">${esc(r.first_name)} ${esc(r.last_name)}</td>
                 <td style="padding:6px 12px;border-bottom:1px solid #fee2e2;color:#b91c1c;font-weight:600">${esc(r.allergies!)}</td>
               </tr>`).join('')}
             </table>
           </div>`

    return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111">
      <h2 style="margin:0 0 4px">🍽️ Menjador · ${esc(campName)}</h2>
      <p style="margin:0 0 16px;color:#666">${dateLabel}</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:16px;text-align:center;margin-bottom:16px">
        <div style="font-size:40px;font-weight:800;color:#15803d;line-height:1">${total}</div>
        <div style="color:#166534;font-weight:600">menús a preparar</div>
      </div>
      <table style="border-collapse:collapse;width:100%">
        <thead><tr>
          <th style="text-align:left;padding:6px 12px;border-bottom:2px solid #ddd;color:#555">Grup</th>
          <th style="text-align:right;padding:6px 12px;border-bottom:2px solid #ddd;color:#555">Menús</th>
        </tr></thead>
        <tbody>${groupRows}</tbody>
      </table>
      ${allergyBlock}
      <p style="margin:24px 0 0;color:#9ca3af;font-size:12px">Enviament automàtic · CampManager · presents amb menjador contractat a les 09:30</p>
    </div>`
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
    const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const EMAIL_API_KEY = Deno.env.get('EMAIL_API_KEY') ?? ''

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
    })

    // Auth: X-Cron-Key (validated against a Vault secret) OR X-Api-Key == EMAIL_API_KEY
    let authed = false
    const cronKey = req.headers.get('X-Cron-Key')
    const apiKey = req.headers.get('X-Api-Key')
    if (cronKey) {
        const { data: okKey } = await supabase.rpc('verify_cron_key', { p_key: cronKey })
        authed = okKey === true
    }
    if (!authed && apiKey && EMAIL_API_KEY && apiKey === EMAIL_API_KEY) authed = true
    if (!authed) return json({ success: false, error: 'No autorizado' }, 401)

    const body = await req.json().catch(() => ({}))
    const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : todayMadrid()
    const dryRun = body.dry_run === true

    const { data, error } = await supabase.rpc('menjador_present_report', { p_date: date })
    if (error) return json({ success: false, error: error.message }, 500)

    const rows = (data ?? []) as Row[]

    // Group rows by camp
    const byCamp = new Map<string, Row[]>()
    for (const r of rows) {
        if (!byCamp.has(r.camp_id)) byCamp.set(r.camp_id, [])
        byCamp.get(r.camp_id)!.push(r)
    }

    const dateLabel = new Date(date + 'T12:00:00').toLocaleDateString('ca-ES', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    })

    // Dry run: just return the computed summary
    if (dryRun) {
        const summary = [...byCamp.values()].map(rs => ({
            camp: rs[0].camp_name,
            total: rs.length,
            with_allergies: rs.filter(r => r.allergies).length,
        }))
        return json({ success: true, dry_run: true, date, camps: summary, recipients: RECIPIENTS })
    }

    if (byCamp.size === 0) {
        return json({ success: true, date, sent: [], note: 'Sin centros con presentes+menjador hoy' })
    }

    // ── SMTP config (same secrets as the send-email function) ─────────────────
    const fromAddr = (Deno.env.get('SMTP_FROM_DEFAULT') ?? '').trim().toLowerCase()
    if (!fromAddr) return json({ success: false, error: 'Falta SMTP_FROM_DEFAULT' }, 500)
    const fromName = Deno.env.get('SMTP_FROM_NAME') ?? 'CampManager'
    const from = fromName ? `${fromName} <${fromAddr}>` : fromAddr

    let smtpUser = Deno.env.get('SMTP_USERNAME')!
    let smtpPass = Deno.env.get('SMTP_PASSWORD')!
    const accountsRaw = Deno.env.get('SMTP_ACCOUNTS')
    if (accountsRaw) {
        try {
            const acc = (JSON.parse(accountsRaw) as Record<string, { user: string; pass: string }>)[fromAddr]
            if (acc?.user && acc?.pass) { smtpUser = acc.user; smtpPass = acc.pass }
        } catch { /* ignore malformed SMTP_ACCOUNTS */ }
    }

    const connection = {
        hostname: Deno.env.get('SMTP_HOSTNAME')!,
        port: Number(Deno.env.get('SMTP_PORT') ?? '465'),
        tls: (Deno.env.get('SMTP_TLS') ?? 'true') === 'true',
        auth: { username: smtpUser, password: smtpPass },
    }

    // Keep the Subject header pure ASCII: emoji/accents force RFC2047 encoded-words
    // which denomailer folds incorrectly for longer subjects (corrupts the email).
    // NFD splits accents into base+combining marks; stripping non-ASCII then
    // leaves the plain base letters (é -> e). Emoji/·/… are dropped too.
    const asciify = (s: string) =>
        s.normalize('NFD').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim()

    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

    // Send one email per camp — a FRESH SMTP connection per message (reusing one
    // client across sends can corrupt subsequent messages). Hostinger throttles
    // rapid connection bursts, so we space sends out and retry once on failure.
    const results: { camp: string; total: number; ok: boolean; error?: string }[] = []
    const camps = [...byCamp.values()]
    for (let i = 0; i < camps.length; i++) {
        const rs = camps[i]
        const campName = rs[0].camp_name
        const html = buildHtml(campName, dateLabel, rs)
        const subject = asciify(`Menjador ${campName} - ${date.split('-').reverse().join('/')}: ${rs.length} menus`)
        const logRow = {
            organization_id: ORG_ID,
            from_address: fromAddr,
            to_addresses: RECIPIENTS,
            subject,
            source: 'automation',
            sent_by: null as string | null,
        }

        let ok = false
        let lastErr = ''
        for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
            try {
                const client = new SMTPClient({ connection })
                await client.send({
                    from,
                    to: RECIPIENTS,
                    subject,
                    content: `Menjador ${campName} ${date}: ${rs.length} menus`,
                    html,
                })
                await client.close()
                ok = true
            } catch (err) {
                lastErr = err instanceof Error ? err.message : 'Error SMTP'
                if (attempt < 3) await sleep(3000) // backoff before retry
            }
        }

        await supabase.from('email_log').insert(
            ok ? { ...logRow, status: 'sent' } : { ...logRow, status: 'failed', error: lastErr }
        )
        results.push(ok ? { camp: campName, total: rs.length, ok: true }
                        : { camp: campName, total: rs.length, ok: false, error: lastErr })

        if (i < camps.length - 1) await sleep(1500) // throttle between camps
    }

    return json({ success: true, date, sent: results, recipients: RECIPIENTS })
})
