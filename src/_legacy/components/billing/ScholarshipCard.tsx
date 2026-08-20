import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { GraduationCap, Save, Loader2, CheckCircle } from 'lucide-react';

type BecaType = 'none' | 'percent' | 'amount';

export function ScholarshipCard({ childId }: { childId: string }) {
    const [type, setType] = useState<BecaType>('none');
    const [value, setValue] = useState('0');
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    useEffect(() => {
        let active = true;
        supabase
            .from('children')
            .select('scholarship_type, scholarship_value, scholarship_note')
            .eq('id', childId)
            .single()
            .then(({ data }) => {
                if (!active) return;
                if (data) {
                    setType((data.scholarship_type as BecaType) ?? 'none');
                    setValue(String(data.scholarship_value ?? 0));
                    setNote(data.scholarship_note ?? '');
                }
                setLoading(false);
            });
        return () => { active = false; };
    }, [childId]);

    const save = async () => {
        setSaving(true);
        setSaved(false);
        const { error } = await supabase.from('children').update({
            scholarship_type: type === 'none' ? null : type,
            scholarship_value: type === 'none' ? 0 : (parseFloat(value) || 0),
            scholarship_note: note || null,
        }).eq('id', childId);
        setSaving(false);
        if (!error) {
            setSaved(true);
            setTimeout(() => setSaved(false), 2500);
        }
    };

    if (loading) return null;

    return (
        <div className="card border border-emerald-200 bg-emerald-50/40">
            <div className="flex items-center gap-2 mb-3">
                <GraduationCap className="w-5 h-5 text-emerald-600" />
                <h3 className="font-semibold text-gray-900">Beca</h3>
                {type !== 'none' && (
                    <span className="ml-auto text-sm font-semibold text-emerald-700">
                        {type === 'percent' ? `-${value || 0}%` : `-${value || 0} €`}
                    </span>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <select
                    value={type}
                    onChange={e => setType(e.target.value as BecaType)}
                    className="input !py-1.5 w-auto text-sm"
                >
                    <option value="none">Sin beca</option>
                    <option value="percent">% porcentaje</option>
                    <option value="amount">€ fijo</option>
                </select>
                {type !== 'none' && (
                    <div className="relative">
                        <input
                            type="number" min="0" step="0.01"
                            value={value}
                            onChange={e => setValue(e.target.value)}
                            className="input !py-1.5 w-28 pr-7 text-right text-sm"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
                            {type === 'percent' ? '%' : '€'}
                        </span>
                    </div>
                )}
                {type !== 'none' && (
                    <input
                        type="text" placeholder="Motivo (opcional)"
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        className="input !py-1.5 flex-1 min-w-[140px] text-sm"
                    />
                )}
                <button onClick={save} disabled={saving} className="btn-secondary text-sm py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Guardar
                </button>
                {saved && <span className="text-sm text-green-600 inline-flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Guardado</span>}
            </div>
            <p className="text-xs text-gray-500 mt-2">Se aplica automáticamente en la facturación del niño.</p>
        </div>
    );
}
