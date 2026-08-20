import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import { toast } from '../../components/ui/feedback';
import {
    ClipboardList, Check, X, Clock, Loader2,
    ChevronDown, ChevronUp, AlertCircle
} from 'lucide-react';

interface CenterChangeRequest {
    id: string;
    organization_id: string;
    family_id: string;
    child_id: string;
    camp_id: string;
    week_ids: string[];
    reason?: string;
    status: 'pending' | 'approved' | 'rejected';
    review_notes?: string;
    reviewed_by?: string;
    reviewed_at?: string;
    enrollment_id?: string;
    created_at: string;
    // joined
    child_name?: string;
    family_name?: string;
    camp_name?: string;
    week_labels?: string[];
}

const STATUS_CONFIG = {
    pending:  { label: 'Pendiente',  color: 'bg-amber-100 text-amber-700',  icon: Clock },
    approved: { label: 'Aprobada',   color: 'bg-green-100 text-green-700',  icon: Check },
    rejected: { label: 'Rechazada',  color: 'bg-red-100 text-red-700',      icon: X },
};

export function EnrollmentRequestsPage() {
    const { user } = useAuth();
    const { camps } = useDataStore();
    const [requests, setRequests] = useState<CenterChangeRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
    const [expanded, setExpanded] = useState<string | null>(null);
    const [processing, setProcessing] = useState<string | null>(null);
    const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

    const load = useCallback(async () => {
        if (!user?.organization_id) return;
        setLoading(true);

        const { data: raw } = await supabase
            .from('center_change_requests')
            .select('*')
            .eq('organization_id', user.organization_id)
            .order('created_at', { ascending: false });

        if (!raw) { setLoading(false); return; }

        // Enrich with child, family and week names
        const childIds = [...new Set(raw.map(r => r.child_id))];
        const familyIds = [...new Set(raw.map(r => r.family_id))];
        const allWeekIds = [...new Set(raw.flatMap(r => r.week_ids ?? []))];

        const [childrenRes, familiesRes, weeksRes] = await Promise.all([
            childIds.length ? supabase.from('children').select('id, first_name, last_name').in('id', childIds) : { data: [] },
            familyIds.length ? supabase.from('families').select('id, primary_contact_name').in('id', familyIds) : { data: [] },
            allWeekIds.length ? supabase.from('weeks').select('id, name, week_number, start_date, end_date').in('id', allWeekIds) : { data: [] },
        ]);

        const childMap = Object.fromEntries((childrenRes.data ?? []).map(c => [c.id, `${c.first_name} ${c.last_name}`]));
        const familyMap = Object.fromEntries((familiesRes.data ?? []).map(f => [f.id, f.primary_contact_name]));
        const weekMap = Object.fromEntries((weeksRes.data ?? []).map(w => {
            const start = new Date(w.start_date + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
            const end = new Date(w.end_date + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
            return [w.id, `${w.name || `Sem. ${w.week_number}`} (${start}–${end})`];
        }));

        setRequests(raw.map(r => ({
            ...r,
            child_name: childMap[r.child_id] ?? 'Desconocido',
            family_name: familyMap[r.family_id] ?? 'Desconocida',
            camp_name: camps.find(c => c.id === r.camp_id)?.name ?? 'Centro',
            week_labels: (r.week_ids ?? []).map((wid: string) => weekMap[wid] ?? wid),
        })));
        setLoading(false);
    }, [user?.organization_id, camps]);

    useEffect(() => { load(); }, [load]);

    const handleApprove = async (req: CenterChangeRequest) => {
        setProcessing(req.id);
        try {
            // 1. Crear enrollment
            const { data: enrollment, error: enrollErr } = await supabase
                .from('enrollments')
                .insert({
                    organization_id: req.organization_id,
                    child_id: req.child_id,
                    camp_id: req.camp_id,
                    status: 'confirmed',
                    notes: req.reason ?? null,
                })
                .select()
                .single();

            if (enrollErr) throw new Error(enrollErr.message);

            // 2. Crear enrollment_services vacíos por semana (sin servicio concreto — admin los asigna después)
            // Solo marcamos la semana, sin servicio específico por ahora
            // (La lógica de servicios se gestiona desde el perfil del niño)

            // 3. Actualizar solicitud
            const { error: updErr } = await supabase
                .from('center_change_requests')
                .update({
                    status: 'approved',
                    reviewed_by: user!.id,
                    reviewed_at: new Date().toISOString(),
                    enrollment_id: enrollment.id,
                })
                .eq('id', req.id);

            if (updErr) throw new Error(updErr.message);
            await load();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Error al aprobar');
        } finally {
            setProcessing(null);
        }
    };

    const handleReject = async (req: CenterChangeRequest) => {
        setProcessing(req.id);
        try {
            const { error: updErr } = await supabase
                .from('center_change_requests')
                .update({
                    status: 'rejected',
                    reviewed_by: user!.id,
                    reviewed_at: new Date().toISOString(),
                    review_notes: rejectNotes[req.id] || null,
                })
                .eq('id', req.id);

            if (updErr) throw new Error(updErr.message);
            await load();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Error al rechazar');
        } finally {
            setProcessing(null);
        }
    };

    const filtered = filter === 'all' ? requests : requests.filter(r => r.status === filter);
    const pendingCount = requests.filter(r => r.status === 'pending').length;

    return (
        <div className="space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <ClipboardList className="w-6 h-6 text-blue-600" />
                        Solicitudes de inscripción
                    </h1>
                    <p className="text-sm text-gray-500 mt-0.5">Solicitudes de cambio de centro enviadas por padres</p>
                </div>
                {pendingCount > 0 && (
                    <span className="px-3 py-1 bg-amber-500 text-white text-sm font-bold rounded-full">
                        {pendingCount} pendiente{pendingCount > 1 ? 's' : ''}
                    </span>
                )}
            </div>

            {/* Filtros */}
            <div className="flex gap-2 flex-wrap">
                {(['pending', 'approved', 'rejected', 'all'] as const).map(f => (
                    <button
                        key={f}
                        onClick={() => setFilter(f)}
                        className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                            filter === f ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                    >
                        {f === 'all' ? 'Todas' : STATUS_CONFIG[f].label}
                        {f === 'pending' && pendingCount > 0 && (
                            <span className="ml-1.5 px-1.5 py-0.5 bg-amber-500 text-white text-xs rounded-full">{pendingCount}</span>
                        )}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-16">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
            ) : filtered.length === 0 ? (
                <div className="card text-center py-12">
                    <ClipboardList className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                    <p className="font-medium text-gray-700">No hay solicitudes {filter !== 'all' ? STATUS_CONFIG[filter as keyof typeof STATUS_CONFIG]?.label.toLowerCase() + 's' : ''}</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filtered.map(req => {
                        const isExpanded = expanded === req.id;
                        const cfg = STATUS_CONFIG[req.status];
                        const StatusIcon = cfg.icon;
                        const isProcessing = processing === req.id;

                        return (
                            <div key={req.id} className="card p-0 overflow-hidden">
                                {/* Row */}
                                <div
                                    className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors"
                                    onClick={() => setExpanded(isExpanded ? null : req.id)}
                                >
                                    <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium flex-shrink-0 ${cfg.color}`}>
                                        <StatusIcon className="w-3 h-3" />
                                        {cfg.label}
                                    </span>

                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-gray-900 text-sm">{req.child_name}</p>
                                        <p className="text-xs text-gray-500">{req.family_name} · {req.camp_name}</p>
                                    </div>

                                    <div className="text-xs text-gray-400 flex-shrink-0">
                                        {new Date(req.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}
                                    </div>

                                    {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                                </div>

                                {/* Detalle expandido */}
                                {isExpanded && (
                                    <div className="border-t border-gray-100 px-4 py-4 space-y-4">
                                        {/* Info */}
                                        <div className="grid grid-cols-2 gap-3 text-sm">
                                            <div>
                                                <p className="text-xs text-gray-500">Niño/a</p>
                                                <p className="font-medium text-gray-900">{req.child_name}</p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500">Familia</p>
                                                <p className="font-medium text-gray-900">{req.family_name}</p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500">Centro solicitado</p>
                                                <p className="font-medium text-gray-900">{req.camp_name}</p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500">Solicitado el</p>
                                                <p className="font-medium text-gray-900">
                                                    {new Date(req.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Semanas */}
                                        <div>
                                            <p className="text-xs text-gray-500 mb-1.5">Semanas solicitadas</p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {req.week_labels?.map((label, i) => (
                                                    <span key={i} className="px-2 py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium">
                                                        {label}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Motivo */}
                                        {req.reason && (
                                            <div className="p-3 bg-gray-50 rounded-lg">
                                                <p className="text-xs text-gray-500 mb-1">Motivo del padre</p>
                                                <p className="text-sm text-gray-800">{req.reason}</p>
                                            </div>
                                        )}

                                        {/* Notas de rechazo si ya fue rechazada */}
                                        {req.status === 'rejected' && req.review_notes && (
                                            <div className="p-3 bg-red-50 rounded-lg flex gap-2">
                                                <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                                                <div>
                                                    <p className="text-xs font-medium text-red-700">Motivo de rechazo</p>
                                                    <p className="text-sm text-gray-800 mt-0.5">{req.review_notes}</p>
                                                </div>
                                            </div>
                                        )}

                                        {/* Acciones solo si pendiente */}
                                        {req.status === 'pending' && (
                                            <div className="space-y-3 pt-1">
                                                <textarea
                                                    placeholder="Nota de rechazo (opcional)..."
                                                    value={rejectNotes[req.id] ?? ''}
                                                    onChange={e => setRejectNotes(prev => ({ ...prev, [req.id]: e.target.value }))}
                                                    className="input resize-none text-sm"
                                                    rows={2}
                                                />
                                                <div className="flex gap-3">
                                                    <button
                                                        onClick={() => handleApprove(req)}
                                                        disabled={isProcessing}
                                                        className="flex-1 flex items-center justify-center gap-2 py-2 bg-green-600 hover:bg-green-700 text-white font-medium rounded-xl text-sm transition-colors disabled:opacity-50"
                                                    >
                                                        {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                                                        Aprobar e inscribir
                                                    </button>
                                                    <button
                                                        onClick={() => handleReject(req)}
                                                        disabled={isProcessing}
                                                        className="flex-1 flex items-center justify-center gap-2 py-2 bg-red-50 hover:bg-red-100 text-red-700 font-medium rounded-xl text-sm border border-red-200 transition-colors disabled:opacity-50"
                                                    >
                                                        {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                                                        Rechazar
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {req.status === 'approved' && req.enrollment_id && (
                                            <div className="flex items-center gap-2 p-3 bg-green-50 rounded-lg text-sm text-green-700">
                                                <Check className="w-4 h-4" />
                                                Inscripción creada automáticamente
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
