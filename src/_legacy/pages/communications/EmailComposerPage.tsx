import { useState, useMemo } from 'react';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { confirmDialog } from '../../components/ui/feedback';
import {
    Mail, Send, Loader2, AlertCircle, CheckCircle, Users, Building2, UserCog, PencilLine,
} from 'lucide-react';

// Sender aliases (must exist as Hostinger mailboxes + be in SMTP_ACCOUNTS)
const SENDERS = [
    { addr: 'no-reply@elnasdepinotxo.net', label: 'no-reply (automático)' },
    { addr: 'families@elnasdepinotxo.net', label: 'families (familias)' },
    { addr: 'equip@elnasdepinotxo.net', label: 'equip (personal)' },
    { addr: 'coordinacio@elnasdepinotxo.net', label: 'coordinació' },
    { addr: 'administracio@elnasdepinotxo.net', label: 'administració' },
    { addr: 'avisos@elnasdepinotxo.net', label: 'avisos' },
    { addr: 'info@elnasdepinotxo.net', label: 'info' },
];

type Mode = 'manual' | 'families' | 'staff' | 'camp';
const CHUNK = 40; // recipients per email (BCC) to respect SMTP limits

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export function EmailComposerPage() {
    const { families, staff, enrollments, childFamilies, camps } = useDataStore();

    const [from, setFrom] = useState(SENDERS[1].addr); // families by default
    const [replyTo, setReplyTo] = useState('info@elnasdepinotxo.net');
    const [mode, setMode] = useState<Mode>('families');
    const [campId, setCampId] = useState('');
    const [manual, setManual] = useState('');
    const [subject, setSubject] = useState('');
    const [bodyText, setBodyText] = useState('');

    const [sending, setSending] = useState(false);
    const [progress, setProgress] = useState({ done: 0, total: 0 });
    const [result, setResult] = useState<{ ok: number; fail: number; recipients: number } | null>(null);
    const [error, setError] = useState('');

    // Resolve recipient emails based on the selected mode
    const recipients = useMemo(() => {
        let emails: string[] = [];
        if (mode === 'manual') {
            emails = manual.split(/[\s,;]+/).map(e => e.trim()).filter(Boolean);
        } else if (mode === 'families') {
            emails = families.map(f => f.email).filter(Boolean) as string[];
        } else if (mode === 'staff') {
            emails = staff.map(s => s.email).filter(Boolean) as string[];
        } else if (mode === 'camp' && campId) {
            const childIds = new Set(
                enrollments.filter(e => e.camp_id === campId && e.status !== 'cancelled').map(e => e.child_id)
            );
            const famIds = new Set(
                childFamilies.filter(cf => childIds.has(cf.child_id)).map(cf => cf.family_id)
            );
            emails = families.filter(f => famIds.has(f.id)).map(f => f.email).filter(Boolean) as string[];
        }
        // dedupe + lowercase + valid
        return [...new Set(emails.map(e => e.toLowerCase()))].filter(isEmail);
    }, [mode, manual, families, staff, enrollments, childFamilies, campId]);

    const buildHtml = (text: string) => {
        const escaped = text
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/\n/g, '<br>');
        return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;line-height:1.5">
${escaped}
<hr style="border:none;border-top:1px solid #eee;margin:24px 0 8px">
<p style="font-size:12px;color:#888">Llumya</p>
</div>`;
    };

    const chunk = <T,>(arr: T[], n: number): T[][] => {
        const out: T[][] = [];
        for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
        return out;
    };

    const handleSend = async () => {
        setError('');
        if (!subject.trim()) { setError('Falta el asunto.'); return; }
        if (!bodyText.trim()) { setError('Falta el contenido.'); return; }
        if (recipients.length === 0) { setError('No hay destinatarios válidos.'); return; }
        const ok2 = await confirmDialog({
            title: `Enviar a ${recipients.length} destinatario${recipients.length !== 1 ? 's' : ''}`,
            message: 'El envío se hará por lotes y puede tardar unos minutos.',
            confirmLabel: 'Enviar',
        });
        if (!ok2) return;

        setSending(true);
        setResult(null);
        const batches = chunk(recipients, CHUNK);
        setProgress({ done: 0, total: batches.length });
        const html = buildHtml(bodyText);
        let ok = 0, fail = 0;

        for (let i = 0; i < batches.length; i++) {
            try {
                const { data, error: err } = await supabase.functions.invoke('send-email', {
                    body: { from, replyTo, bcc: batches[i], subject: subject.trim(), html },
                });
                if (err || !data?.success) fail += batches[i].length;
                else ok += batches[i].length;
            } catch {
                fail += batches[i].length;
            }
            setProgress({ done: i + 1, total: batches.length });
            if (i < batches.length - 1) await new Promise(r => setTimeout(r, 1200)); // throttle for SMTP limits
        }

        setResult({ ok, fail, recipients: recipients.length });
        setSending(false);
    };

    const modeBtn = (m: Mode, icon: React.ReactNode, label: string) => (
        <button
            onClick={() => setMode(m)}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors ${mode === m ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-gray-500 hover:bg-gray-50 border border-transparent'}`}
        >
            {icon}{label}
        </button>
    );

    return (
        <div className="max-w-2xl mx-auto space-y-6 animate-fadeIn">
            <div>
                <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                    <Mail className="w-6 h-6 text-blue-600" /> Enviar email
                </h1>
                <p className="text-gray-500">Comunicación por correo a familias o personal</p>
            </div>

            {result ? (
                <div className="card text-center py-10">
                    <CheckCircle className="w-14 h-14 mx-auto text-green-500 mb-3" />
                    <h2 className="text-xl font-bold text-gray-900">{result.ok} / {result.recipients} enviados</h2>
                    {result.fail > 0 && <p className="text-sm text-red-600 mt-1">{result.fail} fallidos</p>}
                    <button onClick={() => { setResult(null); setSubject(''); setBodyText(''); }} className="btn-primary mt-6">
                        Nuevo correo
                    </button>
                </div>
            ) : (
                <div className="card space-y-5">
                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                            <AlertCircle className="w-4 h-4 flex-shrink-0" />{error}
                        </div>
                    )}

                    {/* From + Reply-to */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="label">Remitente</label>
                            <select value={from} onChange={e => setFrom(e.target.value)} className="input">
                                {SENDERS.map(s => <option key={s.addr} value={s.addr}>{s.label}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="label">Responder a</label>
                            <input value={replyTo} onChange={e => setReplyTo(e.target.value)} className="input" placeholder="info@elnasdepinotxo.net" />
                        </div>
                    </div>

                    {/* Recipient mode */}
                    <div>
                        <label className="label">Destinatarios</label>
                        <div className="flex gap-1.5 flex-wrap">
                            {modeBtn('families', <Users className="w-4 h-4" />, 'Familias')}
                            {modeBtn('camp', <Building2 className="w-4 h-4" />, 'Por centro')}
                            {modeBtn('staff', <UserCog className="w-4 h-4" />, 'Personal')}
                            {modeBtn('manual', <PencilLine className="w-4 h-4" />, 'Manual')}
                        </div>
                    </div>

                    {mode === 'camp' && (
                        <select value={campId} onChange={e => setCampId(e.target.value)} className="input">
                            <option value="">Selecciona un centro...</option>
                            {camps.filter(c => c.is_active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    )}
                    {mode === 'manual' && (
                        <textarea
                            value={manual} onChange={e => setManual(e.target.value)} rows={3} className="input"
                            placeholder="Correos separados por coma, espacio o salto de línea"
                        />
                    )}

                    <div className="flex items-center gap-2 text-sm text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                        <Users className="w-4 h-4 text-gray-400" />
                        <strong className="text-gray-800">{recipients.length}</strong> destinatario{recipients.length !== 1 ? 's' : ''} válido{recipients.length !== 1 ? 's' : ''}
                        {recipients.length > CHUNK && <span className="text-gray-400">· {Math.ceil(recipients.length / CHUNK)} envíos por lotes</span>}
                    </div>

                    {/* Subject + body */}
                    <div>
                        <label className="label">Asunto</label>
                        <input value={subject} onChange={e => setSubject(e.target.value)} className="input" />
                    </div>
                    <div>
                        <label className="label">Mensaje</label>
                        <textarea value={bodyText} onChange={e => setBodyText(e.target.value)} rows={10} className="input" placeholder="Escribe el mensaje..." />
                        <p className="text-xs text-gray-400 mt-1">Texto plano; los saltos de línea se respetan. Se envía en BCC (los destinatarios no se ven entre sí).</p>
                    </div>

                    {sending && (
                        <div className="space-y-2">
                            <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                                <div className="bg-blue-600 h-2 rounded-full transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                            </div>
                            <p className="text-xs text-center text-gray-500">Enviando lote {progress.done} / {progress.total}...</p>
                        </div>
                    )}

                    <button onClick={handleSend} disabled={sending || recipients.length === 0} className="btn-primary w-full inline-flex items-center justify-center gap-2 disabled:opacity-50">
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        {sending ? 'Enviando...' : `Enviar a ${recipients.length} destinatario${recipients.length !== 1 ? 's' : ''}`}
                    </button>
                </div>
            )}
        </div>
    );
}
