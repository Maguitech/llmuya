import { useState } from 'react';
import { X, Loader2, Send, Mail, Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface Props {
    /** Destinatario. Normalmente el correo del contacto de la solicitud. */
    to: string;
    /** Nombre para personalizar las plantillas. */
    contactName: string;
    childName: string;
    onClose: () => void;
}

/**
 * Plantillas para los tres mensajes que más se repiten al revisar solicitudes.
 * Ahorran escribir lo mismo veinte veces en septiembre, y se pueden editar
 * antes de enviar.
 */
const TEMPLATES: {
    key: string;
    label: string;
    subject: string;
    body: (contact: string, child: string) => string;
}[] = [
    {
        key: 'blank',
        label: 'En blanco',
        subject: '',
        body: () => '',
    },
    {
        key: 'confirm',
        label: 'Plaça confirmada',
        subject: 'Plaça confirmada a Llumya',
        body: (contact, child) =>
            `Hola ${contact},\n\n` +
            `Us confirmem la plaça de ${child} a les activitats sol·licitades. ` +
            `Ben aviat rebreu un correu per accedir al portal de famílies, on podreu ` +
            `consultar els horaris, l'assistència i els rebuts.\n\n` +
            `Qualsevol dubte, responeu a aquest missatge.\n\n` +
            `Una salutació,\nEquip de Llumya`,
    },
    {
        key: 'changed',
        label: 'Canvi de grup o horari',
        subject: "Canvi d'horari a la inscripció",
        body: (contact, child) =>
            `Hola ${contact},\n\n` +
            `Us escrivim per la inscripció de ${child}. El grup que havíeu demanat no ` +
            `té places disponibles, però us en podem oferir un altre.\n\n` +
            `[Indiqueu aquí el nou centre, activitat i horari]\n\n` +
            `Confirmeu-nos si us va bé i ho deixem tancat.\n\n` +
            `Una salutació,\nEquip de Llumya`,
    },
    {
        key: 'missing',
        label: 'Falten dades',
        subject: 'Ens falten algunes dades de la inscripció',
        body: (contact, child) =>
            `Hola ${contact},\n\n` +
            `Hem rebut la inscripció de ${child}, però ens falten algunes dades per ` +
            `poder-la tancar:\n\n` +
            `- [Indiqueu què falta: IBAN, al·lèrgies, autoritzacions…]\n\n` +
            `Podeu respondre a aquest mateix correu.\n\n` +
            `Una salutació,\nEquip de Llumya`,
    },
];

/** Convierte el texto plano en HTML respetando los saltos de línea. */
function toHtml(text: string): string {
    const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    return `<!doctype html>
<html><body style="margin:0;background:#e4ddd3;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1f2937">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="background:#1e3a5f;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0">
      <span style="font-size:22px;font-weight:700">Llumya</span>
    </div>
    <div style="background:#fff;padding:28px 24px;border-radius:0 0 12px 12px;line-height:1.6;white-space:pre-wrap">${escaped}</div>
    <p style="text-align:center;color:#6b7280;font-size:12px;margin:20px 0 0">
      On cada infant descobreix la seva llum.
    </p>
  </div>
</body></html>`;
}

/**
 * Envía un correo a la familia desde la bandeja de solicitudes.
 *
 * Pasa por la Edge Function `send-email`, que decide proveedor y deja registro
 * en `email_log`. No se envía nada desde el navegador: las credenciales del
 * correo viven solo en el servidor.
 */
export function SendMessageModal({ to, contactName, childName, onClose }: Props) {
    const firstName = contactName.split(' ')[0] || contactName;

    const [template, setTemplate] = useState('blank');
    const [subject, setSubject] = useState('');
    const [body, setBody] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    function applyTemplate(key: string) {
        setTemplate(key);
        const t = TEMPLATES.find((x) => x.key === key);
        if (!t) return;
        setSubject(t.subject);
        setBody(t.body(firstName, childName));
    }

    async function handleSend() {
        if (!subject.trim()) {
            setError('Falta el asunto.');
            return;
        }
        if (!body.trim()) {
            setError('El mensaje está vacío.');
            return;
        }
        setSending(true);
        setError(null);
        try {
            const { data, error: fnError } = await supabase.functions.invoke('send-email', {
                body: {
                    to,
                    subject: subject.trim(),
                    text: body,
                    html: toHtml(body),
                },
            });
            if (fnError) throw fnError;
            if (data?.success === false) throw new Error(data.error ?? 'No se pudo enviar');
            setSent(true);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al enviar el mensaje');
        } finally {
            setSending(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto animate-slideIn">
                <div className="flex items-start justify-between p-4 sm:p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
                    <div className="min-w-0">
                        <h2 className="text-lg font-semibold text-gray-900">Enviar mensaje</h2>
                        <p className="text-sm text-gray-500 mt-1 flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{to}</span>
                        </p>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-4 sm:p-6 space-y-5">
                    {sent ? (
                        <div className="text-center py-8">
                            <div
                                className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center"
                                style={{ backgroundColor: 'var(--llumya-green)' }}
                            >
                                <Check className="w-7 h-7 text-white" />
                            </div>
                            <p className="text-gray-900 font-medium">Mensaje enviado</p>
                            <p className="text-sm text-gray-500 mt-1">
                                Queda registrado en el historial de correo.
                            </p>
                            <button className="btn-primary mt-6" onClick={onClose}>
                                Cerrar
                            </button>
                        </div>
                    ) : (
                        <>
                            <div>
                                <label className="label">Plantilla</label>
                                <div className="flex flex-wrap gap-2">
                                    {TEMPLATES.map((t) => (
                                        <button
                                            key={t.key}
                                            type="button"
                                            onClick={() => applyTemplate(t.key)}
                                            className={`chip border transition-colors ${
                                                template === t.key
                                                    ? 'text-white border-transparent'
                                                    : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
                                            }`}
                                            style={
                                                template === t.key
                                                    ? { backgroundColor: 'var(--llumya-navy)' }
                                                    : undefined
                                            }
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="label">Asunto</label>
                                <input
                                    className="input"
                                    value={subject}
                                    onChange={(e) => setSubject(e.target.value)}
                                    placeholder="Sobre la inscripció de…"
                                />
                            </div>

                            <div>
                                <label className="label">Mensaje</label>
                                <textarea
                                    className="input min-h-56 font-sans"
                                    value={body}
                                    onChange={(e) => setBody(e.target.value)}
                                    placeholder="Escribe aquí el mensaje…"
                                />
                                <p className="text-xs text-gray-500 mt-1">
                                    Se envía con la cabecera de Llumya. Los saltos de línea se
                                    respetan tal cual.
                                </p>
                            </div>

                            {error && (
                                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                                    {error}
                                </div>
                            )}

                            <div className="flex gap-3">
                                <button className="btn-secondary flex-1" onClick={onClose}>
                                    Cancelar
                                </button>
                                <button
                                    className="btn-primary flex-1 flex items-center justify-center gap-2"
                                    disabled={sending}
                                    onClick={handleSend}
                                >
                                    {sending ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Send className="w-4 h-4" />
                                    )}
                                    Enviar
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
