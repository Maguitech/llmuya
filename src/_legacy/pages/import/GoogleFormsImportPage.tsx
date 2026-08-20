import { useState, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Upload, CheckCircle, AlertCircle, ChevronRight,
    Loader2, FileSpreadsheet, ArrowRight, Info,
} from 'lucide-react';
import {
    parseGoogleFormsFile,
    suggestCampForColumn,
    type WeekMapping,
    type ImportPreview,
} from '../../utils/googleFormsParser';
import type { Week } from '../../types';

type Step = 'upload' | 'map' | 'import';

interface ImportResult {
    total: number;
    ok: number;
    errors: { row: number; name: string; error: string }[];
}

export function GoogleFormsImportPage() {
    const { user } = useAuth();
    const { camps } = useDataStore();

    const [step, setStep] = useState<Step>('upload');
    const [preview, setPreview] = useState<ImportPreview | null>(null);
    const [mappings, setMappings] = useState<WeekMapping[]>([]);
    const [allWeeks, setAllWeeks] = useState<Week[]>([]);
    const [allGroups, setAllGroups] = useState<{ id: string; camp_id: string; name: string; age_min: number | null; age_max: number | null }[]>([]);
    const [services, setServices] = useState<{ id: string; code: string; name: string }[]>([]);
    const [importing, setImporting] = useState(false);
    const [importProgress, setImportProgress] = useState(0);
    const [importCurrent, setImportCurrent] = useState('');
    const [result, setResult] = useState<ImportResult | null>(null);
    const [dragOver, setDragOver] = useState(false);

    // Load DB weeks and services once
    const loadDbData = useCallback(async () => {
        const [weeksRes, servicesRes, groupsRes] = await Promise.all([
            supabase.from('weeks').select('*'),
            supabase.from('services').select('id, code, name').eq('is_active', true),
            supabase.from('groups').select('id, camp_id, name, age_min, age_max'),
        ]);
        setAllWeeks(weeksRes.data ?? []);
        setServices(servicesRes.data ?? []);
        setAllGroups(groupsRes.data ?? []);
        return { weeks: weeksRes.data ?? [], services: servicesRes.data ?? [], groups: groupsRes.data ?? [] };
    }, []);

    const handleFile = useCallback(async (file: File) => {
        const buffer = await file.arrayBuffer();
        const parsed = parseGoogleFormsFile(buffer);
        const { weeks } = await loadDbData();

        // Build mappings with auto-suggestion
        const maps: WeekMapping[] = parsed.weekColumns.map(col => ({
            ...col,
            assignedCampId: suggestCampForColumn(col, camps, weeks),
            weekId: null,
        }));

        // Resolve weekId for auto-suggested camps
        maps.forEach(m => {
            if (m.assignedCampId) {
                const w = weeks.find(w => w.camp_id === m.assignedCampId && w.start_date === m.startDate && w.end_date === m.endDate);
                m.weekId = w?.id ?? null;
            }
        });

        setPreview(parsed);
        setMappings(maps);
        setStep('map');
    }, [camps, loadDbData]);

    const onDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) handleFile(file);
    }, [handleFile]);

    const onFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) handleFile(file);
    }, [handleFile]);

    const updateMapping = (colIndex: number, campId: string) => {
        setMappings(prev => prev.map(m => {
            if (m.colIndex !== colIndex) return m;
            const week = allWeeks.find(w => w.camp_id === campId && w.start_date === m.startDate && w.end_date === m.endDate);
            return { ...m, assignedCampId: campId, weekId: week?.id ?? null };
        }));
    };

    const allMapped = mappings.every(m => m.assignedCampId && m.weekId);
    const unmappedCount = mappings.filter(m => !m.weekId).length;

    // ─── Import logic ──────────────────────────────────────────────────────

    const runImport = async () => {
        if (!preview || !user?.organization_id) return;
        setImporting(true);
        setImportProgress(0);
        setImportCurrent('');

        const errors: ImportResult['errors'] = [];
        let ok = 0;

        // Build col → { campId, weekId } lookup
        const colToWeek: Record<number, { campId: string; weekId: string }> = {};
        for (const m of mappings) {
            if (m.assignedCampId && m.weekId) {
                colToWeek[m.colIndex] = { campId: m.assignedCampId, weekId: m.weekId };
            }
        }

        // Build service code → id lookup
        const serviceByCode: Record<string, string> = {};
        for (const s of services) {
            if (s.code) serviceByCode[s.code] = s.id;
        }

        for (let ri = 0; ri < preview.rows.length; ri++) {
            const row = preview.rows[ri];
            const fullName = `${row.child.first_name} ${row.child.last_name}`;
            setImportCurrent(fullName);
            setImportProgress(ri);
            try {
                // 1. Upsert family by email
                let familyId: string;
                const { data: existingFamily } = await supabase
                    .from('families')
                    .select('id')
                    .eq('email', row.family.email)
                    .eq('organization_id', user.organization_id)
                    .maybeSingle();

                if (existingFamily) {
                    familyId = existingFamily.id;
                } else {
                    const { data: newFamily, error: familyErr } = await supabase
                        .from('families')
                        .insert({
                            organization_id: user.organization_id,
                            primary_contact_name: row.family.primary_contact_name,
                            primary_contact_relationship: row.family.primary_contact_relationship,
                            email: row.family.email || null,
                            email_secondary: row.family.email_secondary || null,
                            phone1: row.family.phone1 || null,
                            phone2: row.family.phone2 || null,
                            address: row.family.address || null,
                            city: row.family.city || null,
                            country: 'España',
                            internal_notes: row.family.authorized_pickups_raw
                                ? `Autoritzats recollida: ${row.family.authorized_pickups_raw}` : null,
                            portal_access_enabled: false,
                            preferred_language: 'ca',
                        })
                        .select('id')
                        .single();
                    if (familyErr) throw new Error(`Família: ${familyErr.message}`);
                    familyId = newFamily!.id;
                }

                // 2. Upsert child by name + birth_date
                let childId: string;
                const { data: existingChild } = await supabase
                    .from('children')
                    .select('id')
                    .eq('first_name', row.child.first_name)
                    .eq('last_name', row.child.last_name)
                    .eq('organization_id', user.organization_id)
                    .maybeSingle();

                if (existingChild) {
                    childId = existingChild.id;
                    // Ensure family link exists — may be missing if child was imported
                    // from another file previously and the link was never created.
                    const { data: existingLink } = await supabase
                        .from('children_families')
                        .select('id')
                        .eq('child_id', childId)
                        .eq('family_id', familyId)
                        .maybeSingle();
                    if (!existingLink) {
                        await supabase.from('children_families').insert({ child_id: childId, family_id: familyId, is_primary: true, can_pickup: true });
                    }
                } else {
                    const rawDate = row.child.birth_date?.replace(/\s/g, '') ?? '';
                    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

                    const { data: newChild, error: childErr } = await supabase
                        .from('children')
                        .insert({
                            organization_id: user.organization_id,
                            first_name: row.child.first_name,
                            last_name: row.child.last_name,
                            birth_date: safeDate,
                            school: row.child.school || null,
                            grade: (row.child.grade || '').slice(0, 20) || null,
                            tshirt_size: (row.child.tshirt_size || '').slice(0, 20) || null,
                            notes: row.child.notes || null,
                            is_active: true,
                        })
                        .select('id')
                        .single();
                    if (childErr) throw new Error(`Nen: ${childErr.message}`);
                    childId = newChild!.id;

                    // 3. Link child to family
                    await supabase.from('children_families').insert({ child_id: childId, family_id: familyId, is_primary: true, can_pickup: true });

                    // 4. Medical info (only if has data)
                    const hasMedical = row.medical.allergies.length > 0 || row.medical.medications.length > 0 || row.medical.has_chronic_illness;
                    if (hasMedical) {
                        await supabase.from('child_medical_info').insert({
                            child_id: childId,
                            allergies: row.medical.allergies,
                            medications: row.medical.medications,
                            medical_conditions: row.medical.has_chronic_illness ? [row.medical.chronic_illness_details] : [],
                            vaccinations_complete: row.medical.vaccinations_complete,
                        });
                    }
                }

                // 5. Calcular edat del nen (a 1 juliol de l'any del campament)
                const campYear = preview.year;
                const refDate = new Date(campYear, 6, 1); // 1 juliol
                const ageAtCamp = row.child.birth_date
                    ? Math.floor((refDate.getTime() - new Date(row.child.birth_date).getTime()) / (365.25 * 24 * 3600 * 1000))
                    : null;

                // Fallback per curs: retorna age_min equivalent per poder buscar el grup
                const gradeToAgeMin = (grade: string): number | null => {
                    const g = grade.toUpperCase().replace(/[°ºÈÈ\s]/g, '');
                    if (['I3','P3'].includes(g)) return 3;
                    if (['I4','P4'].includes(g)) return 4;
                    if (['I5','P5'].includes(g)) return 5;
                    if (['1R','1','1O'].includes(g)) return 6;
                    if (['2N','2','2O'].includes(g)) return 7;
                    if (['3R','3','3O'].includes(g)) return 8;
                    if (['4T','4','4O'].includes(g)) return 9;  // edge: pot ser petits o mitjans
                    if (['5E','5','5O'].includes(g)) return 10;
                    if (['6E','6','6O'].includes(g)) return 11;
                    return null;
                };

                // Helper: trobar grup per camp i edat (amb fallback per curs)
                const findGroup = (campId: string): string | null => {
                    const ageToUse = (ageAtCamp !== null && ageAtCamp >= 3)
                        ? ageAtCamp
                        : gradeToAgeMin(row.child.grade ?? '');

                    if (ageToUse === null) return null;

                    const group = allGroups.find(g =>
                        g.camp_id === campId &&
                        g.age_min !== null && g.age_max !== null &&
                        ageToUse >= g.age_min && ageToUse <= g.age_max
                    );
                    return group?.id ?? null;
                };

                // 7. Group week enrollments by camp
                const byCamp: Record<string, { weekId: string; services: string[] }[]> = {};
                for (const we of row.weekEnrollments) {
                    const mapping = colToWeek[we.colIndex];
                    if (!mapping) continue;
                    if (!byCamp[mapping.campId]) byCamp[mapping.campId] = [];
                    byCamp[mapping.campId].push({ weekId: mapping.weekId, services: we.services });
                }

                // 8. For each camp → create enrollment + enrollment_services
                for (const [campId, weekData] of Object.entries(byCamp)) {
                    const groupId = findGroup(campId);

                    // Upsert enrollment
                    let enrollmentId: string;
                    const { data: existingEnroll } = await supabase
                        .from('enrollments')
                        .select('id')
                        .eq('child_id', childId)
                        .eq('camp_id', campId)
                        .maybeSingle();

                    if (existingEnroll) {
                        // Actualitzar grup si no en tenia
                        if (groupId) {
                            await supabase.from('enrollments').update({ group_id: groupId }).eq('id', existingEnroll.id);
                        }
                        enrollmentId = existingEnroll.id;
                    } else {
                        const { data: newEnroll, error: enrollErr } = await supabase
                            .from('enrollments')
                            .insert({
                                organization_id: user.organization_id,
                                child_id: childId,
                                camp_id: campId,
                                status: 'confirmed',
                                group_id: groupId,
                            })
                            .select('id')
                            .single();
                        if (enrollErr) throw new Error(`Inscripció: ${enrollErr.message}`);
                        enrollmentId = newEnroll!.id;
                    }

                    // enrollment_services: one per service per week
                    for (const { weekId, services: serviceCodes } of weekData) {
                        for (const code of serviceCodes) {
                            const serviceId = serviceByCode[code];
                            if (!serviceId) continue;

                            const { data: existingES } = await supabase
                                .from('enrollment_services')
                                .select('id')
                                .eq('enrollment_id', enrollmentId)
                                .eq('service_id', serviceId)
                                .eq('week_id', weekId)
                                .maybeSingle();

                            if (!existingES) {
                                await supabase.from('enrollment_services').insert({
                                    enrollment_id: enrollmentId,
                                    service_id: serviceId,
                                    week_id: weekId,
                                    days: [1, 2, 3, 4, 5],
                                });
                            }
                        }
                    }
                }

                ok++;
                setImportProgress(ri + 1);
            } catch (err) {
                errors.push({
                    row: row.rowIndex + 1,
                    name: fullName,
                    error: err instanceof Error ? err.message : 'Error desconegut',
                });
            }
        }

        setResult({ total: preview.totalRows, ok, errors });
        setImporting(false);
        setStep('import');
    };

    // ─── Render ────────────────────────────────────────────────────────────

    return (
        <div className="max-w-3xl mx-auto space-y-6 animate-fadeIn">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">Importar des de Google Forms</h1>
                <p className="text-sm text-gray-500 mt-1">Importació automàtica de famílies, nens, inscripcions i serveis</p>
            </div>

            {/* Stepper */}
            <div className="flex items-center gap-2 text-sm">
                {(['upload', 'map', 'import'] as Step[]).map((s, i) => (
                    <div key={s} className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                            step === s ? 'bg-blue-600 text-white' :
                            (['upload','map','import'].indexOf(step) > i) ? 'bg-green-500 text-white' :
                            'bg-gray-200 text-gray-500'
                        }`}>{i + 1}</div>
                        <span className={step === s ? 'font-medium text-gray-900' : 'text-gray-400'}>
                            {s === 'upload' ? 'Arxiu' : s === 'map' ? 'Mapeig' : 'Importar'}
                        </span>
                        {i < 2 && <ChevronRight className="w-4 h-4 text-gray-300" />}
                    </div>
                ))}
            </div>

            {/* ── Step 1: Upload ─────────────────────────────────────────── */}
            {step === 'upload' && (
                <div
                    onDrop={onDrop}
                    onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    className={`border-2 border-dashed rounded-2xl p-12 text-center transition-colors ${
                        dragOver ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-gray-400'
                    }`}
                >
                    <FileSpreadsheet className="w-12 h-12 mx-auto text-gray-400 mb-4" />
                    <h3 className="font-semibold text-gray-900 mb-1">Arrossega l'Excel aquí</h3>
                    <p className="text-sm text-gray-500 mb-4">o selecciona l'arxiu manualment</p>
                    <label className="btn-primary cursor-pointer inline-flex items-center gap-2">
                        <Upload className="w-4 h-4" />
                        Seleccionar arxiu
                        <input type="file" accept=".xlsx,.xls" className="hidden" onChange={onFileInput} />
                    </label>
                    <div className="mt-6 flex items-start gap-2 p-3 bg-blue-50 rounded-xl text-sm text-blue-700 text-left">
                        <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <p>Compatible amb respostes de Google Forms. Les columnes de setmana es detecten automàticament i es mapegen als centres creats a la BD.</p>
                    </div>
                </div>
            )}

            {/* ── Step 2: Map columns ────────────────────────────────────── */}
            {step === 'map' && preview && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="font-medium text-gray-900">{preview.totalRows} registres detectats</p>
                            <p className="text-sm text-gray-500">Confirma el mapeig de setmanes → centres</p>
                        </div>
                        {unmappedCount > 0 && (
                            <span className="px-3 py-1 bg-amber-100 text-amber-700 rounded-full text-sm font-medium">
                                {unmappedCount} sense assignar
                            </span>
                        )}
                    </div>

                    <div className="card p-0 overflow-hidden">
                        <div className="grid grid-cols-3 gap-0 px-4 py-2 bg-gray-50 border-b border-gray-100 text-xs font-medium text-gray-500 uppercase tracking-wide">
                            <div>Columna Excel</div>
                            <div>Dates</div>
                            <div>Centre assignat</div>
                        </div>
                        <div className="divide-y divide-gray-50">
                            {mappings.map(m => {
                                const campOptions = camps.filter(c =>
                                    allWeeks.some(w => w.camp_id === c.id && w.start_date === m.startDate && w.end_date === m.endDate)
                                );
                                const isOk = !!(m.assignedCampId && m.weekId);

                                return (
                                    <div key={m.colIndex} className="grid grid-cols-3 gap-3 px-4 py-3 items-center">
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-gray-900 truncate" title={m.header}>
                                                {m.centerHint ? <span className="text-blue-600">{m.centerHint} · </span> : null}
                                                {m.header.match(/SETMANA\s*\d+/i)?.[0] ?? m.header.substring(0, 20)}
                                            </p>
                                        </div>
                                        <div className="text-sm text-gray-500">
                                            {m.startDate.slice(5).split('-').reverse().join('/')} – {m.endDate.slice(5).split('-').reverse().join('/')}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {campOptions.length === 0 ? (
                                                <span className="text-xs text-red-500 flex items-center gap-1">
                                                    <AlertCircle className="w-3.5 h-3.5" /> Sense setmana a la BD
                                                </span>
                                            ) : (
                                                <>
                                                    <select
                                                        value={m.assignedCampId ?? ''}
                                                        onChange={e => updateMapping(m.colIndex, e.target.value)}
                                                        className={`input py-1.5 text-sm flex-1 ${!m.assignedCampId ? 'border-amber-400' : ''}`}
                                                    >
                                                        <option value="">Selecciona centre...</option>
                                                        {campOptions.map(c => (
                                                            <option key={c.id} value={c.id}>{c.name}</option>
                                                        ))}
                                                    </select>
                                                    {isOk && <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />}
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Preview rows */}
                    <div className="card p-0 overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-100 text-sm font-medium text-gray-700">
                            Previsualització (primers 5 registres)
                        </div>
                        <div className="divide-y divide-gray-50">
                            {preview.rows.slice(0, 5).map(row => (
                                <div key={row.rowIndex} className="px-4 py-2.5 flex items-center gap-4">
                                    <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-xs font-bold text-blue-600 flex-shrink-0">
                                        {row.child.first_name.charAt(0)}{row.child.last_name.charAt(0)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-gray-900">{row.child.first_name} {row.child.last_name}</p>
                                        <p className="text-xs text-gray-500">{row.family.primary_contact_name} · {row.family.city}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                        {[...new Set(row.weekEnrollments.flatMap(we => {
                                            const m = mappings.find(mp => mp.colIndex === we.colIndex);
                                            return m?.assignedCampId ? [camps.find(c => c.id === m.assignedCampId)?.name ?? ''] : [];
                                        }))].filter(Boolean).map(name => (
                                            <span key={name} className="px-1.5 py-0.5 bg-green-100 text-green-700 rounded text-xs">{name}</span>
                                        ))}
                                    </div>
                                    <span className="text-xs text-gray-400 flex-shrink-0">
                                        {row.weekEnrollments.length} setmane{row.weekEnrollments.length !== 1 ? 's' : ''}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {importing && (
                        <div className="card space-y-3">
                            <div className="flex items-center gap-3">
                                <Loader2 className="w-5 h-5 animate-spin text-blue-600 flex-shrink-0" />
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-gray-900">Important...</p>
                                    <p className="text-xs text-gray-500 truncate">{importCurrent}</p>
                                </div>
                                <span className="text-sm font-semibold text-gray-700 flex-shrink-0">
                                    {importProgress} / {preview.totalRows}
                                </span>
                            </div>
                            <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                                <div
                                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                                    style={{ width: `${preview.totalRows > 0 ? (importProgress / preview.totalRows) * 100 : 0}%` }}
                                />
                            </div>
                            <p className="text-xs text-center text-gray-400">
                                {Math.round(preview.totalRows > 0 ? (importProgress / preview.totalRows) * 100 : 0)}% completat
                            </p>
                        </div>
                    )}

                    <button
                        onClick={runImport}
                        disabled={!allMapped || importing}
                        className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50 py-3"
                    >
                        {importing
                            ? <><Loader2 className="w-5 h-5 animate-spin" /> Important...</>
                            : <><ArrowRight className="w-5 h-5" /> Importar {preview.totalRows} registres</>
                        }
                    </button>
                </div>
            )}

            {/* ── Step 3: Results ────────────────────────────────────────── */}
            {step === 'import' && result && (
                <div className="space-y-4">
                    <div className={`card text-center py-8 ${result.errors.length === 0 ? 'bg-green-50' : 'bg-amber-50'}`}>
                        {result.errors.length === 0
                            ? <CheckCircle className="w-14 h-14 mx-auto text-green-500 mb-3" />
                            : <AlertCircle className="w-14 h-14 mx-auto text-amber-500 mb-3" />
                        }
                        <h2 className="text-xl font-bold text-gray-900">
                            {result.ok} / {result.total} importats correctament
                        </h2>
                        {result.errors.length > 0 && (
                            <p className="text-sm text-amber-700 mt-1">{result.errors.length} errors</p>
                        )}
                    </div>

                    {result.errors.length > 0 && (
                        <div className="card p-0 overflow-hidden">
                            <div className="px-4 py-3 border-b border-gray-100 text-sm font-medium text-red-700 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4" /> Registres amb error
                            </div>
                            <div className="divide-y divide-gray-50">
                                {result.errors.map((e, i) => (
                                    <div key={i} className="px-4 py-3">
                                        <p className="text-sm font-medium text-gray-900">Fila {e.row} · {e.name}</p>
                                        <p className="text-xs text-red-600 mt-0.5">{e.error}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <button onClick={() => { setStep('upload'); setPreview(null); setResult(null); setMappings([]); }}
                        className="btn-secondary w-full">
                        Importar un altre arxiu
                    </button>
                </div>
            )}
        </div>
    );
}
