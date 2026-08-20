import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Inbox,
    Check,
    X,
    Loader2,
    Mail,
    Phone,
    CreditCard,
    AlertTriangle,
    RefreshCw,
    Shuffle,
    MessageSquare,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { ReassignRequestModal } from '../../components/requests/ReassignRequestModal';
import { SendMessageModal } from '../../components/requests/SendMessageModal';
import { ACTIVITY_TYPES, formatWeekdays, formatTimeRange } from '../../lib/activityTypes';
import { getAge } from '../../utils/ageUtils';
import type { EnrollmentRequest, Child, Family, Enrollment } from '../../types';

type Filter = 'submitted' | 'converted' | 'rejected' | 'all';

const FILTERS: { value: Filter; label: string }[] = [
    { value: 'submitted', label: 'Pendientes' },
    { value: 'converted', label: 'Aprobadas' },
    { value: 'rejected', label: 'Rechazadas' },
    { value: 'all', label: 'Todas' },
];

/**
 * Bandeja de solicitudes del portal público.
 *
 * Aprobar llama a `approve_enrollment_request`, que crea familia, niño e
 * inscripciones en una sola transacción en el servidor. Hacerlo desde aquí
 * en varios pasos dejaría datos a medias si algo fallara por el camino.
 */
export function EnrollmentRequestsPage() {
    const centers = useDataStore((s) => s.centers);
    const activities = useDataStore((s) => s.activities);
    const activityGroups = useDataStore((s) => s.activityGroups);
    const setChildren = useDataStore((s) => s.setChildren);
    const setFamilies = useDataStore((s) => s.setFamilies);
    const setEnrollments = useDataStore((s) => s.setEnrollments);

    const [requests, setRequests] = useState<EnrollmentRequest[]>([]);
    const [filter, setFilter] = useState<Filter>('submitted');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reassigning, setReassigning] = useState<EnrollmentRequest | null>(null);
    const [messaging, setMessaging] = useState<EnrollmentRequest | null>(null);

    /** Las solicitudes son volátiles: se consultan aquí, no van al store. */
    const load = useCallback(async () => {
        setLoading(true);
        const query = supabase
            .from('enrollment_requests')
            .select('*')
            .order('submitted_at', { ascending: false, nullsFirst: false });

        const { data, error: dbError } = await (filter === 'all'
            ? query
            : query.eq('status', filter));

        if (dbError) setError(dbError.message);
        else setRequests((data ?? []) as EnrollmentRequest[]);
        setLoading(false);
    }, [filter]);

    useEffect(() => {
        void load();
    }, [load]);

    /** Tras aprobar, recargamos lo que la función creó en el servidor. */
    async function refreshStore(orgId: string) {
        const [ch, fa, en] = await Promise.all([
            supabase.from('children').select('*').eq('organization_id', orgId),
            supabase.from('families').select('*').eq('organization_id', orgId),
            supabase.from('enrollments').select('*').eq('organization_id', orgId),
        ]);
        if (ch.data) setChildren(ch.data as Child[]);
        if (fa.data) setFamilies(fa.data as Family[]);
        if (en.data) setEnrollments(en.data as Enrollment[]);
    }

    async function approve(request: EnrollmentRequest) {
        setBusy(request.id);
        setError(null);
        try {
            const { data, error: rpcError } = await supabase.rpc('approve_enrollment_request', {
                p_request_id: request.id,
            });
            if (rpcError) throw rpcError;

            // La función devuelve un json, no una tabla: sus nombres de salida
            // chocaban con columnas homónimas y Postgres abortaba por ambigüedad.
            const result = data as
                | { child_id: string; family_id: string; enrollments_created: number }
                | null;

            if (request.organization_id) await refreshStore(request.organization_id);

            // Invitación al portal de familias. Va después del alta y no la
            // bloquea: si el correo falla, el niño ya está inscrito y la
            // invitación se puede reenviar desde el botón de la ficha.
            let inviteNote = '';
            if (result?.family_id) {
                try {
                    const { data: inv, error: invError } = await supabase.functions.invoke(
                        'invite-family',
                        { body: { family_id: result.family_id } }
                    );
                    if (invError) throw invError;
                    if (inv?.already_invited) inviteNote = '\nLa familia ya tenía acceso al portal.';
                    else if (inv?.email_sent) inviteNote = `\nInvitación enviada a ${request.parent_email}.`;
                    else inviteNote = `\nAcceso creado, pero el correo no salió: ${inv?.message ?? ''}`;
                } catch (e) {
                    inviteNote =
                        '\nEl alta se hizo, pero no se pudo invitar al portal: ' +
                        (e instanceof Error ? e.message : 'error desconocido');
                }
            }

            await load();

            if (result) {
                alert(
                    `Alta creada: ${result.enrollments_created} inscripción(es) para ` +
                        `${request.child_first_name} ${request.child_last_name}.` +
                        inviteNote
                );
            }
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al aprobar la solicitud');
        } finally {
            setBusy(null);
        }
    }

    async function reject(request: EnrollmentRequest) {
        const notes = prompt('Motivo del rechazo (opcional):');
        if (notes === null) return;

        setBusy(request.id);
        try {
            const { error: dbError } = await supabase
                .from('enrollment_requests')
                .update({
                    status: 'rejected',
                    reviewed_at: new Date().toISOString(),
                    review_notes: notes || null,
                })
                .eq('id', request.id);
            if (dbError) throw dbError;
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Error al rechazar');
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Solicitudes de inscripción</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Altas recibidas desde el formulario público
                    </p>
                </div>
                <button
                    className="btn-secondary flex items-center gap-2"
                    onClick={() => void load()}
                    disabled={loading}
                >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar
                </button>
            </header>

            <div className="card flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                    <button
                        key={f.value}
                        type="button"
                        onClick={() => setFilter(f.value)}
                        className={`chip border transition-colors ${
                            filter === f.value
                                ? 'text-white border-transparent'
                                : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
                        }`}
                        style={
                            filter === f.value
                                ? { backgroundColor: 'var(--llumya-navy)' }
                                : undefined
                        }
                    >
                        {f.label}
                    </button>
                ))}
            </div>

            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            {loading ? (
                <div className="flex justify-center py-16 text-gray-400">
                    <Loader2 className="w-6 h-6 animate-spin" />
                </div>
            ) : requests.length === 0 ? (
                <div className="card text-center py-12">
                    <Inbox className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                        {filter === 'submitted'
                            ? 'No hay solicitudes pendientes.'
                            : 'No hay solicitudes con este filtro.'}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {requests.map((r) => {
                        const center = centers.find((c) => c.id === r.center_id);
                        const requested = (r.requested_group_ids ?? [])
                            .map((id) => {
                                const g = activityGroups.find((x) => x.id === id);
                                const a = activities.find((x) => x.id === g?.activity_id);
                                return g && a ? { group: g, activity: a } : null;
                            })
                            .filter(Boolean) as {
                            group: (typeof activityGroups)[number];
                            activity: (typeof activities)[number];
                        }[];

                        const pending = r.status === 'submitted';

                        return (
                            <article key={r.id} className="card">
                                <div className="flex flex-wrap items-start justify-between gap-4">
                                    <div className="min-w-0">
                                        <h2 className="font-semibold text-gray-900">
                                            {r.child_first_name} {r.child_last_name}
                                            <span className="ml-2 text-sm font-normal text-gray-500">
                                                {getAge(r.child_birth_date)} años
                                                {r.child_grade && ` · ${r.child_grade}`}
                                            </span>
                                        </h2>
                                        <p className="text-sm text-gray-500 mt-0.5">
                                            {center?.name ?? 'Sin centro'}
                                            {r.submitted_at &&
                                                ` · ${new Date(r.submitted_at).toLocaleDateString('es-ES')}`}
                                        </p>
                                    </div>
                                    <StatusChip status={r.status} />
                                </div>

                                {/* Contacto */}
                                <div className="mt-4 grid sm:grid-cols-3 gap-3 text-sm">
                                    <div>
                                        <p className="text-xs text-gray-500 mb-0.5">Contacto</p>
                                        <p className="text-gray-900">
                                            {r.parent_first_name} {r.parent_last_name}
                                        </p>
                                        <p className="text-gray-500 text-xs capitalize">
                                            {r.parent_relationship}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-500 mb-0.5">Email</p>
                                        <a
                                            href={`mailto:${r.parent_email}`}
                                            className="text-gray-900 hover:underline flex items-center gap-1.5"
                                        >
                                            <Mail className="w-3.5 h-3.5 text-gray-400" />
                                            {r.parent_email}
                                        </a>
                                        <a
                                            href={`tel:${r.parent_phone}`}
                                            className="text-gray-900 hover:underline flex items-center gap-1.5 mt-0.5"
                                        >
                                            <Phone className="w-3.5 h-3.5 text-gray-400" />
                                            {r.parent_phone}
                                        </a>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-500 mb-0.5">Domiciliación</p>
                                        {r.iban ? (
                                            <p className="text-gray-900 font-mono text-xs flex items-center gap-1.5">
                                                <CreditCard className="w-3.5 h-3.5 text-gray-400" />
                                                {r.iban}
                                            </p>
                                        ) : (
                                            <p className="chip bg-amber-50 text-amber-700">
                                                Sin IBAN
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Actividades solicitadas */}
                                {requested.length > 0 && (
                                    <div className="mt-4">
                                        <p className="text-xs text-gray-500 mb-2">
                                            Actividades solicitadas
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            {requested.map(({ group, activity }) => {
                                                const meta = ACTIVITY_TYPES[activity.type];
                                                return (
                                                    <span
                                                        key={group.id}
                                                        className={`chip ${meta.bg} ${meta.text}`}
                                                        title={`${formatWeekdays(group.weekdays)} ${formatTimeRange(group.time_start, group.time_end)}`}
                                                    >
                                                        {activity.name}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* Salud y observaciones */}
                                {(r.allergies_details ||
                                    r.medications_details ||
                                    r.medical_conditions_details ||
                                    r.parent_notes) && (
                                    <div className="mt-4 rounded-lg bg-gray-50 p-3 text-sm space-y-1">
                                        {r.allergies_details && (
                                            <p className="flex gap-2 text-amber-800">
                                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                                <span>
                                                    <strong>Alergias:</strong> {r.allergies_details}
                                                </span>
                                            </p>
                                        )}
                                        {r.medications_details && (
                                            <p className="text-gray-600">
                                                <strong>Medicación:</strong> {r.medications_details}
                                            </p>
                                        )}
                                        {r.medical_conditions_details && (
                                            <p className="text-gray-600">
                                                <strong>Condiciones:</strong>{' '}
                                                {r.medical_conditions_details}
                                            </p>
                                        )}
                                        {r.parent_notes && (
                                            <p className="text-gray-600">
                                                <strong>Observaciones:</strong> {r.parent_notes}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* Acciones */}
                                <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap gap-3">
                                    {pending ? (
                                        <>
                                            <button
                                                className="btn-primary flex items-center gap-2 text-sm"
                                                disabled={busy === r.id}
                                                onClick={() => approve(r)}
                                            >
                                                {busy === r.id ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <Check className="w-4 h-4" />
                                                )}
                                                Aprobar y dar de alta
                                            </button>
                                            <button
                                                className="btn-secondary flex items-center gap-2 text-sm"
                                                disabled={busy === r.id}
                                                onClick={() => setReassigning(r)}
                                            >
                                                <Shuffle className="w-4 h-4" />
                                                Reasignar
                                            </button>
                                            <button
                                                className="btn-secondary flex items-center gap-2 text-sm"
                                                disabled={busy === r.id}
                                                onClick={() => reject(r)}
                                            >
                                                <X className="w-4 h-4" />
                                                Rechazar
                                            </button>
                                        </>
                                    ) : (
                                        r.child_id && (
                                            <Link
                                                to={`/app/children/${r.child_id}`}
                                                className="btn-secondary text-sm"
                                            >
                                                Ver ficha del niño
                                            </Link>
                                        )
                                    )}
                                    {/* Escribir a la familia vale en cualquier
                                        estado: también se avisa de un rechazo
                                        o se pide un dato que falta. */}
                                    <button
                                        className="btn-secondary flex items-center gap-2 text-sm"
                                        onClick={() => setMessaging(r)}
                                    >
                                        <MessageSquare className="w-4 h-4" />
                                        Enviar mensaje
                                    </button>
                                    {r.review_notes && (
                                        <p className="text-sm text-gray-500 self-center">
                                            {r.review_notes}
                                        </p>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {reassigning && (
                <ReassignRequestModal
                    request={reassigning}
                    onClose={() => setReassigning(null)}
                    onSaved={() => void load()}
                />
            )}

            {messaging && (
                <SendMessageModal
                    to={messaging.parent_email}
                    contactName={`${messaging.parent_first_name} ${messaging.parent_last_name}`}
                    childName={messaging.child_first_name}
                    onClose={() => setMessaging(null)}
                />
            )}
        </div>
    );
}

function StatusChip({ status }: { status: EnrollmentRequest['status'] }) {
    const map: Record<string, { label: string; className: string }> = {
        draft: { label: 'Borrador', className: 'bg-gray-100 text-gray-600' },
        submitted: { label: 'Pendiente', className: 'bg-amber-50 text-amber-700' },
        under_review: { label: 'En revisión', className: 'bg-blue-50 text-blue-700' },
        approved: { label: 'Aprobada', className: 'bg-teal-50 text-teal-700' },
        rejected: { label: 'Rechazada', className: 'bg-red-50 text-red-700' },
        converted: { label: 'Dada de alta', className: 'bg-lime-50 text-lime-700' },
    };
    const s = map[status] ?? map.draft;
    return <span className={`chip ${s.className} shrink-0`}>{s.label}</span>;
}
