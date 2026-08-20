import { useState, useEffect } from 'react';
import { ConfigTabs } from '../../components/config/ConfigTabs';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { Globe, Save, Loader2, CheckCircle, Copy, ExternalLink } from 'lucide-react';

export function PortalConfigPage() {
    const { user } = useAuth();
    const [enabled, setEnabled] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [copied, setCopied] = useState(false);

    const url = `${window.location.origin}/inscripcion`;

    useEffect(() => {
        if (!user?.organization_id) return;
        supabase.from('portal_settings').select('public_enrollment_enabled')
            .eq('organization_id', user.organization_id).maybeSingle()
            .then(({ data }) => {
                if (data) setEnabled(!!data.public_enrollment_enabled);
                setLoading(false);
            });
    }, [user?.organization_id]);

    const save = async (value: boolean) => {
        if (!user?.organization_id) return;
        setSaving(true);
        setSaved(false);
        const { error } = await supabase.from('portal_settings').upsert({
            organization_id: user.organization_id,
            public_enrollment_enabled: value,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'organization_id' });
        setSaving(false);
        if (!error) {
            setEnabled(value);
            setSaved(true);
            setTimeout(() => setSaved(false), 2500);
        }
    };

    if (loading) return <div className="py-24 text-center text-gray-400"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;

    return (
        <div className="space-y-6 animate-fadeIn">
            <ConfigTabs />
            <div className="max-w-2xl space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">Portal de inscripción</h1>
                <p className="text-gray-500">Permite que las familias se inscriban ellas mismas desde una web pública.</p>
            </div>

            <div className="card space-y-4">
                <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                        <Globe className="w-5 h-5 text-indigo-600" />
                        <div>
                            <h2 className="font-semibold text-gray-900">Inscripción pública</h2>
                            <p className="text-sm text-gray-500">{enabled ? 'Activada — las familias pueden inscribirse.' : 'Desactivada — el enlace muestra "cerrado".'}</p>
                        </div>
                    </div>
                    <label className="inline-flex items-center cursor-pointer">
                        <input type="checkbox" className="sr-only peer" checked={enabled} disabled={saving}
                            onChange={e => save(e.target.checked)} />
                        <div className="w-11 h-6 bg-gray-200 peer-checked:bg-indigo-600 rounded-full peer transition-colors relative after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
                    </label>
                </div>

                <div className="border-t border-gray-100 pt-4">
                    <p className="text-sm font-medium text-gray-700 mb-2">Enlace del portal</p>
                    <div className="flex items-center gap-2">
                        <code className="flex-1 text-sm bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 truncate">{url}</code>
                        <button
                            onClick={() => { navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                            className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5"
                        >
                            {copied ? <CheckCircle className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                            {copied ? 'Copiado' : 'Copiar'}
                        </button>
                        <a href={url} target="_blank" rel="noreferrer" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
                            <ExternalLink className="w-4 h-4" /> Abrir
                        </a>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">Comparte este enlace con las familias. Solo funciona mientras la inscripción esté activada.</p>
                </div>

                {saving && <p className="text-sm text-gray-400 inline-flex items-center gap-1"><Loader2 className="w-4 h-4 animate-spin" /> Guardando...</p>}
                {saved && <p className="text-sm text-green-600 inline-flex items-center gap-1"><Save className="w-4 h-4" /> Guardado</p>}
            </div>
            </div>
        </div>
    );
}
