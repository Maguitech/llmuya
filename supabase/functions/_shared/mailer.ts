// Envío de correo con dos proveedores intercambiables.
//
// Se elige por configuración, no por código:
//   · si hay RESEND_API_KEY  → Resend (API HTTP)
//   · si no, y hay SMTP_HOST → SMTP (Hostinger u otro)
//
// Así se puede empezar con el buzón de Hostinger que ya existe y migrar a
// Resend más adelante sin tocar las funciones que envían.

import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

export interface MailMessage {
    to: string[]
    subject: string
    html?: string
    text?: string
    cc?: string[]
    bcc?: string[]
    replyTo?: string
    /** Remitente. Debe pertenecer a EMAIL_DOMAIN. */
    from?: string
    fromName?: string
}

export interface MailResult {
    provider: 'resend' | 'smtp'
    messageId: string | null
}

export function mailProvider(): 'resend' | 'smtp' | null {
    if (Deno.env.get('RESEND_API_KEY')) return 'resend'
    if (Deno.env.get('SMTP_HOST')) return 'smtp'
    return null
}

/** Remitente efectivo, validado contra el dominio permitido. */
export function resolveFrom(msg: MailMessage): { addr: string; display: string } {
    const fallback = Deno.env.get('EMAIL_FROM_DEFAULT')
    if (!fallback) throw new Error('Falta EMAIL_FROM_DEFAULT en los secrets')

    const addr = (msg.from ?? fallback).trim().toLowerCase()
    const domain = Deno.env.get('EMAIL_DOMAIN') ?? ''
    if (domain && !addr.endsWith('@' + domain)) {
        throw new Error(`El remitente debe pertenecer a @${domain}`)
    }
    const name = msg.fromName ?? Deno.env.get('EMAIL_FROM_NAME') ?? ''
    return { addr, display: name ? `${name} <${addr}>` : addr }
}

async function sendWithResend(msg: MailMessage, from: { addr: string; display: string }) {
    const payload: Record<string, unknown> = {
        from: from.display,
        // Resend exige `to`; en envíos con copia oculta se usa el remitente.
        to: msg.to.length ? msg.to : [from.addr],
        subject: msg.subject,
    }
    if (msg.html) payload.html = msg.html
    if (msg.text) payload.text = msg.text
    if (msg.cc?.length) payload.cc = msg.cc
    if (msg.bcc?.length) payload.bcc = msg.bcc
    if (msg.replyTo) payload.reply_to = msg.replyTo

    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok) {
        throw new Error(String(result?.message ?? result?.error ?? `Resend respondió ${res.status}`))
    }
    return { provider: 'resend' as const, messageId: result?.id ?? null }
}

async function sendWithSmtp(msg: MailMessage, from: { addr: string; display: string }) {
    // Hostinger (y la mayoría de proveedores compartidos) exigen que el
    // remitente coincida con el buzón autenticado. SMTP_ACCOUNTS permite
    // tener varias direcciones de envío, cada una con su contraseña.
    let user = Deno.env.get('SMTP_USER') ?? ''
    let pass = Deno.env.get('SMTP_PASSWORD') ?? ''

    const accountsRaw = Deno.env.get('SMTP_ACCOUNTS')
    if (accountsRaw) {
        try {
            const accounts = JSON.parse(accountsRaw) as Record<string, { user: string; pass: string }>
            const acc = accounts[from.addr]
            if (acc?.user && acc?.pass) {
                user = acc.user
                pass = acc.pass
            }
        } catch {
            throw new Error('SMTP_ACCOUNTS no es un JSON válido')
        }
    }
    if (!user || !pass) throw new Error('Faltan SMTP_USER o SMTP_PASSWORD')

    if (from.addr !== user.toLowerCase()) {
        throw new Error(
            `El remitente (${from.addr}) no coincide con el buzón autenticado (${user}). ` +
                'Hostinger rechaza el envío. Añade esa dirección a SMTP_ACCOUNTS.'
        )
    }

    const client = new SMTPClient({
        connection: {
            hostname: Deno.env.get('SMTP_HOST')!,
            port: Number(Deno.env.get('SMTP_PORT') ?? '465'),
            tls: (Deno.env.get('SMTP_TLS') ?? 'true') === 'true',
            auth: { username: user, password: pass },
        },
    })

    try {
        await client.send({
            from: from.display,
            to: msg.to.length ? msg.to : [from.addr],
            cc: msg.cc?.length ? msg.cc : undefined,
            bcc: msg.bcc?.length ? msg.bcc : undefined,
            replyTo: msg.replyTo,
            subject: msg.subject,
            content: msg.text ?? 'Aquest missatge requereix un client compatible amb HTML.',
            html: msg.html,
        })
    } finally {
        // Cerrar siempre: una conexión SMTP colgada agota la función.
        await client.close().catch(() => {})
    }

    // SMTP no devuelve identificador utilizable.
    return { provider: 'smtp' as const, messageId: null }
}

/** Envía el mensaje por el proveedor configurado. */
export async function sendMail(msg: MailMessage): Promise<MailResult> {
    const provider = mailProvider()
    if (!provider) {
        throw new Error(
            'Correo sin configurar. Define RESEND_API_KEY, o bien SMTP_HOST, ' +
                'SMTP_USER y SMTP_PASSWORD en los secrets de las Edge Functions.'
        )
    }
    const from = resolveFrom(msg)
    return provider === 'resend' ? sendWithResend(msg, from) : sendWithSmtp(msg, from)
}
