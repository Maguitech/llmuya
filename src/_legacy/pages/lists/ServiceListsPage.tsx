import { useState, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useDataStore } from '../../stores/dataStore';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';
import { supabase } from '../../lib/supabase';
import {
    Calendar,
    Coffee,
    Users,
    CheckCircle,
    XCircle,
    Clock,
    Printer,
    FileDown,
    Building2,
    AlertTriangle,
} from 'lucide-react';

// Returns ISO day 1=Mon ... 7=Sun
function getISODayOfWeek(dateStr: string): number {
    const d = new Date(dateStr + 'T12:00:00');
    const day = d.getDay();
    return day === 0 ? 7 : day;
}

const DAY_NAMES = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

interface ListChild {
    child_id: string;
    first_name: string;
    last_name: string;
    group_name: string | null;
    attendance_status: string | null;
    non_contracted: boolean;
    allergies: string[];
    allergies_details: string | null;
}

export function ServiceListsPage() {
    const scope = useAttendanceScope();
    const { services, camps, weeks, groups, enrollments, children } = useDataStore();

    const today = new Date().toISOString().split('T')[0];
    const [selectedDate, setSelectedDate] = useState(today);
    const [selectedCampId, setSelectedCampId] = useState<string>(() =>
        scope.autoSelectedCampId ?? scope.campIds[0] ?? ''
    );
    const [selectedServiceId, setSelectedServiceId] = useState<string>(() => services[0]?.id ?? '');

    const [listChildren, setListChildren] = useState<ListChild[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [searched, setSearched] = useState(false);

    // Sync camp when scope loads
    useEffect(() => {
        if (!selectedCampId && scope.campIds.length > 0) {
            setSelectedCampId(scope.autoSelectedCampId ?? scope.campIds[0]);
        }
    }, [scope.autoSelectedCampId, scope.campIds]); // eslint-disable-line react-hooks/exhaustive-deps

    // Sync service default
    useEffect(() => {
        if (!selectedServiceId && services.length > 0) setSelectedServiceId(services[0].id);
    }, [services]); // eslint-disable-line react-hooks/exhaustive-deps

    const activeWeek = weeks.find(w =>
        w.camp_id === selectedCampId &&
        w.start_date <= selectedDate &&
        w.end_date >= selectedDate
    );

    const dow = getISODayOfWeek(selectedDate);
    const selectedService = services.find(s => s.id === selectedServiceId);
    const selectedCamp = camps.find(c => c.id === selectedCampId);

    const handleLoad = async () => {
        if (!selectedServiceId || !selectedCampId || !activeWeek) return;
        setIsLoading(true);
        setSearched(true);

        // 1. Get contracted enrollment_ids for this service + week + day
        const { data: esData } = await supabase
            .from('enrollment_services')
            .select('enrollment_id')
            .eq('service_id', selectedServiceId)
            .eq('week_id', activeWeek.id)
            .contains('days', [dow]);

        const contractedEnrollmentIds = new Set((esData ?? []).map((r: { enrollment_id: string }) => r.enrollment_id));

        if (contractedEnrollmentIds.size === 0) {
            setListChildren([]);
            setIsLoading(false);
            return;
        }

        // 2. Get attendance records for those enrollments on selected date
        const { data: attData } = await supabase
            .from('daily_attendance')
            .select('enrollment_id, status, non_contracted')
            .eq('date', selectedDate)
            .eq('service_id', selectedServiceId)
            .in('enrollment_id', [...contractedEnrollmentIds]);

        const attendanceMap = new Map(
            (attData ?? []).map((a: { enrollment_id: string; status: string; non_contracted: boolean }) =>
                [a.enrollment_id, { status: a.status, non_contracted: a.non_contracted }]
            )
        );

        // 3. Build list from store data
        const result: ListChild[] = [];
        for (const enrollmentId of contractedEnrollmentIds) {
            const enrollment = enrollments.find(e => e.id === enrollmentId);
            if (!enrollment) continue;
            const child = children.find(c => c.id === enrollment.child_id);
            if (!child) continue;
            const group = groups.find(g => g.id === enrollment.group_id);
            const att = attendanceMap.get(enrollmentId);

            result.push({
                child_id: child.id,
                first_name: child.first_name,
                last_name: child.last_name,
                group_name: group?.name ?? null,
                attendance_status: att?.status ?? null,
                non_contracted: att?.non_contracted ?? false,
                allergies: [],
                allergies_details: null,
            });
        }

        // 4. Fetch allergies for the listed children (medical info isn't in the store for all roles)
        const childIds = result.map(r => r.child_id);
        if (childIds.length > 0) {
            const { data: medData } = await supabase
                .from('child_medical_info')
                .select('child_id, allergies, allergies_details')
                .in('child_id', childIds);
            const allergyMap = new Map(
                (medData ?? []).map((m: { child_id: string; allergies: string[] | null; allergies_details: string | null }) =>
                    [m.child_id, { allergies: m.allergies ?? [], details: m.allergies_details ?? null }]
                )
            );
            for (const r of result) {
                const m = allergyMap.get(r.child_id);
                if (m) { r.allergies = m.allergies; r.allergies_details = m.details; }
            }
        }

        result.sort((a, b) =>
            (a.group_name ?? '').localeCompare(b.group_name ?? '') ||
            a.last_name.localeCompare(b.last_name)
        );

        setListChildren(result);
        setIsLoading(false);
    };

    const handlePrint = () => window.print();

    // Texto del estado de asistencia para el PDF
    const statusText = (status: string | null): string => {
        if (!status) return 'Pendiente';
        const m: Record<string, string> = {
            present: 'Presente',
            late: 'Tarde',
            absent: 'Ausente',
            excused: 'Justificado',
            notified_absent: 'Ausencia avisada',
            early_pickup: 'Recogida anticipada',
        };
        return m[status] ?? status;
    };

    const handleDownloadPdf = () => {
        if (listChildren.length === 0) return;
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const marginX = 40;

        const title = `${selectedService?.name ?? ''} — ${selectedCamp?.name ?? ''}`;
        const dateLabel = new Date(selectedDate + 'T12:00:00').toLocaleDateString('es-ES', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
        });

        doc.setFontSize(14);
        doc.text(title, marginX, 40);
        doc.setFontSize(10);
        doc.setTextColor(110);
        doc.text(`${dateLabel}${activeWeek ? ' · ' + activeWeek.name : ''}`, marginX, 58);
        doc.text(
            `Total: ${listChildren.length} · ${presentCount} presentes · ${absentCount} ausentes · ${pendingCount} sin registrar`
            + (allergyCount > 0 ? ` · ${allergyCount} con alergias` : ''),
            marginX, 72,
        );
        doc.setTextColor(0);

        const body = listChildren.map((c, i) => [
            String(i + 1),
            `${c.last_name}, ${c.first_name}`,
            c.group_name ?? '—',
            allergyText(c) ?? '—',
            statusText(c.attendance_status),
        ]);

        autoTable(doc, {
            startY: 88,
            head: [['#', 'Nombre', 'Grupo', 'Alergias', 'Asistencia']],
            body,
            styles: { fontSize: 9, cellPadding: 4, overflow: 'linebreak' },
            headStyles: { fillColor: [243, 244, 246], textColor: 40, fontStyle: 'bold' },
            columnStyles: {
                0: { cellWidth: 24, textColor: [156, 163, 175] },
                4: { cellWidth: 95, fontStyle: 'bold' },
            },
            didParseCell: (data) => {
                if (data.section !== 'body') return;
                const row = listChildren[data.row.index];
                if (!row) return;
                // Color del estado de asistencia
                if (data.column.index === 4) {
                    const s = row.attendance_status ?? '';
                    if (['present', 'late'].includes(s)) data.cell.styles.textColor = [21, 128, 61];
                    else if (['absent', 'excused', 'notified_absent'].includes(s)) data.cell.styles.textColor = [185, 28, 28];
                    else if (s === 'early_pickup') data.cell.styles.textColor = [194, 120, 3];
                    else data.cell.styles.textColor = [156, 163, 175];
                }
                // Alergias en rojo cuando las hay
                if (data.column.index === 3 && allergyText(row)) {
                    data.cell.styles.textColor = [185, 28, 28];
                    data.cell.styles.fontStyle = 'bold';
                }
            },
        });

        const safe = (s?: string) => (s ?? '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
        doc.save(`Lista_${safe(selectedService?.name)}_${safe(selectedCamp?.name)}_${selectedDate}.pdf`);
    };

    const presentCount = listChildren.filter(c => ['present', 'late'].includes(c.attendance_status ?? '')).length;
    const absentCount  = listChildren.filter(c => ['absent', 'excused', 'notified_absent'].includes(c.attendance_status ?? '')).length;
    const pendingCount = listChildren.filter(c => !c.attendance_status).length;

    // Allergy display text for a child (prefer the structured list, fall back to free text)
    const allergyText = (c: ListChild): string | null => {
        if (c.allergies.length > 0) return c.allergies.join(', ');
        if (c.allergies_details) return c.allergies_details;
        return null;
    };
    const allergyCount = listChildren.filter(c => allergyText(c) !== null).length;

    const isAdmin = scope.mode === 'admin';
    const visibleCamps = camps.filter(c => scope.campIds.includes(c.id));

    const statusBadge = (status: string | null) => {
        if (!status) return <span className="text-xs text-gray-400">Pendiente</span>;
        const map: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
            present:         { label: 'Presente',         cls: 'bg-green-100 text-green-700',  icon: <CheckCircle className="w-3 h-3" /> },
            late:            { label: 'Tarde',             cls: 'bg-amber-100 text-amber-700',  icon: <Clock className="w-3 h-3" /> },
            absent:          { label: 'Ausente',           cls: 'bg-red-100 text-red-700',      icon: <XCircle className="w-3 h-3" /> },
            excused:         { label: 'Justificado',       cls: 'bg-blue-100 text-blue-700',    icon: <XCircle className="w-3 h-3" /> },
            notified_absent: { label: 'Ausencia avisada',  cls: 'bg-purple-100 text-purple-700',icon: <XCircle className="w-3 h-3" /> },
            early_pickup:    { label: 'Recogida anticipada', cls: 'bg-orange-100 text-orange-700', icon: <Clock className="w-3 h-3" /> },
        };
        const s = map[status];
        if (!s) return <span className="text-xs text-gray-400">{status}</span>;
        return (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>
                {s.icon}{s.label}
            </span>
        );
    };

    if (scope.mode === 'none') {
        return (
            <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
                <Building2 className="w-12 h-12 text-gray-300" />
                <h2 className="text-xl font-semibold text-gray-800">Sin asignación activa</h2>
                <p className="text-gray-500 max-w-sm">No tienes ningún centro asignado esta semana.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Listas de Servicio</h1>
                    <p className="text-gray-500">Consulta quién tiene contratado cada servicio en un día concreto</p>
                </div>
                {searched && listChildren.length > 0 && (
                    <div className="flex items-center gap-2 print:hidden">
                        <button
                            onClick={handleDownloadPdf}
                            className="btn-primary inline-flex items-center gap-2"
                        >
                            <FileDown className="w-4 h-4" />
                            Descargar PDF
                        </button>
                        <button
                            onClick={handlePrint}
                            className="btn-secondary inline-flex items-center gap-2"
                            title="Imprimir hoja en blanco para firmar"
                        >
                            <Printer className="w-4 h-4" />
                            Imprimir hoja
                        </button>
                    </div>
                )}
            </div>

            {/* Filters */}
            <div className="card print:hidden">
                <div className="flex flex-col md:flex-row gap-3 flex-wrap items-end">
                    <div className="flex items-center gap-2">
                        <Calendar className="w-5 h-5 text-gray-400" />
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={e => { setSelectedDate(e.target.value); setSearched(false); }}
                            className="input w-auto"
                        />
                    </div>

                    {(isAdmin || visibleCamps.length > 1) && (
                        <select
                            value={selectedCampId}
                            onChange={e => { setSelectedCampId(e.target.value); setSearched(false); }}
                            className="input w-auto flex-1"
                        >
                            <option value="">Seleccionar centro...</option>
                            {visibleCamps.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    )}

                    <select
                        value={selectedServiceId}
                        onChange={e => { setSelectedServiceId(e.target.value); setSearched(false); }}
                        className="input w-auto flex-1"
                        disabled={services.length === 0}
                    >
                        <option value="" disabled>Seleccionar servicio...</option>
                        {services.filter(s => s.is_active).map(s => (
                            <option key={s.id} value={s.id}>
                                {s.name}{s.time_start && s.time_end ? ` (${s.time_start.slice(0,5)}–${s.time_end.slice(0,5)})` : ''}
                            </option>
                        ))}
                    </select>

                    <button
                        onClick={handleLoad}
                        disabled={!selectedServiceId || !selectedCampId || isLoading}
                        className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
                    >
                        {isLoading ? (
                            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <Users className="w-4 h-4" />
                        )}
                        Ver lista
                    </button>
                </div>

                {/* Context info */}
                {selectedCampId && selectedServiceId && (
                    <div className="mt-3 text-sm text-gray-500 flex items-center gap-2">
                        <Coffee className="w-4 h-4 text-gray-400" />
                        {activeWeek
                            ? <>Semana activa: <strong className="text-gray-700">{activeWeek.name}</strong> · {DAY_NAMES[dow]}</>
                            : <span className="text-amber-600 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />No hay semana activa para esta fecha en este centro</span>
                        }
                    </div>
                )}
            </div>

            {/* Results */}
            {searched && !isLoading && (
                <>
                    {listChildren.length === 0 ? (
                        <div className="card text-center py-12">
                            <Users className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                            <h3 className="text-lg font-semibold text-gray-900 mb-1">Sin niños contratados</h3>
                            <p className="text-gray-500 text-sm">
                                Ningún niño tiene contratado <strong>{selectedService?.name}</strong> para este día en <strong>{selectedCamp?.name}</strong>.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {/* Stats */}
                            <div className="grid grid-cols-3 gap-4 print:hidden">
                                <div className="card bg-green-50 border-green-200 py-3">
                                    <div className="flex items-center gap-3">
                                        <CheckCircle className="w-7 h-7 text-green-600" />
                                        <div>
                                            <p className="text-xl font-bold text-green-700">{presentCount}</p>
                                            <p className="text-xs text-green-600">Presentes</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="card bg-red-50 border-red-200 py-3">
                                    <div className="flex items-center gap-3">
                                        <XCircle className="w-7 h-7 text-red-600" />
                                        <div>
                                            <p className="text-xl font-bold text-red-700">{absentCount}</p>
                                            <p className="text-xs text-red-600">Ausentes</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="card bg-gray-50 border-gray-200 py-3">
                                    <div className="flex items-center gap-3">
                                        <Clock className="w-7 h-7 text-gray-500" />
                                        <div>
                                            <p className="text-xl font-bold text-gray-700">{pendingCount}</p>
                                            <p className="text-xs text-gray-500">Sin registrar</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Print header (only visible when printing) */}
                            <div className="hidden print:block mb-4">
                                <h2 className="text-xl font-bold">{selectedService?.name} — {selectedCamp?.name}</h2>
                                <p className="text-sm text-gray-600">
                                    {new Date(selectedDate + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                                    {activeWeek ? ` · ${activeWeek.name}` : ''}
                                </p>
                                <p className="text-sm text-gray-600 mt-1">
                                    Total: {listChildren.length} niños
                                    {allergyCount > 0 && <span className="text-red-700 font-medium"> · {allergyCount} con alergias</span>}
                                </p>
                            </div>

                            {/* List table */}
                            <div className="card overflow-hidden p-0 overflow-x-auto">
                                <table className="w-full text-left min-w-[560px]">
                                    <thead>
                                        <tr className="border-b border-gray-100 bg-gray-50 print:bg-gray-100">
                                            <th className="p-3 text-sm font-semibold text-gray-600">#</th>
                                            <th className="p-3 text-sm font-semibold text-gray-600">Nombre</th>
                                            <th className="p-3 text-sm font-semibold text-gray-600">Grupo</th>
                                            <th className="p-3 text-sm font-semibold text-gray-600">Alergias</th>
                                            <th className="p-3 text-sm font-semibold text-gray-600 print:hidden">Asistencia</th>
                                            <th className="p-3 text-sm font-semibold text-gray-600 hidden print:table-cell">✓</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-50">
                                        {listChildren.map((child, i) => (
                                            <tr key={child.child_id} className="hover:bg-gray-50 print:hover:bg-white">
                                                <td className="p-3 text-sm text-gray-400">{i + 1}</td>
                                                <td className="p-3">
                                                    <span className="font-medium text-gray-900">
                                                        {child.last_name}, {child.first_name}
                                                    </span>
                                                </td>
                                                <td className="p-3 text-sm text-gray-500">
                                                    {child.group_name ?? <span className="text-gray-300">—</span>}
                                                </td>
                                                <td className="p-3 text-sm">
                                                    {allergyText(child) ? (
                                                        <span className="inline-flex items-center gap-1 font-medium text-red-700">
                                                            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                                                            {allergyText(child)}
                                                        </span>
                                                    ) : (
                                                        <span className="text-gray-300">—</span>
                                                    )}
                                                </td>
                                                <td className="p-3 print:hidden">
                                                    {statusBadge(child.attendance_status)}
                                                </td>
                                                <td className="p-3 hidden print:table-cell">
                                                    <div className="w-5 h-5 border border-gray-400 rounded" />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t border-gray-200 bg-gray-50">
                                            <td colSpan={2} className="p-3 text-sm font-semibold text-gray-700">
                                                Total: {listChildren.length} niños
                                            </td>
                                            <td colSpan={3} className="p-3 text-sm text-gray-500">
                                                {allergyCount > 0 && (
                                                    <span className="text-red-700 font-medium mr-2">{allergyCount} con alergias</span>
                                                )}
                                                <span className="print:hidden">{presentCount} presentes · {absentCount} ausentes · {pendingCount} sin registrar</span>
                                            </td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
