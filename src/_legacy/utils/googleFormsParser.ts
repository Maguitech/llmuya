import * as XLSX from 'xlsx';

export interface WeekColumnInfo {
    colIndex: number;
    header: string;
    centerHint: string | null;
    startDate: string; // YYYY-MM-DD
    endDate: string;
}

export interface WeekMapping extends WeekColumnInfo {
    assignedCampId: string | null;
    weekId: string | null;
}

export interface ParsedChild {
    first_name: string;
    last_name: string;
    birth_date: string;
    school: string;
    grade: string;
    tshirt_size: string;
    notes: string;
}

export interface ParsedFamily {
    primary_contact_name: string;
    primary_contact_relationship: string;
    email: string;
    email_secondary: string;
    phone1: string;
    phone2: string;
    address: string;
    city: string;
    authorized_pickups_raw: string;
}

export interface ParsedMedical {
    allergies: string[];
    medications: string[];
    has_chronic_illness: boolean;
    chronic_illness_details: string;
    vaccinations_complete: boolean;
}

export interface ParsedWeekEnrollment {
    colIndex: number;
    services: string[]; // ACOLLIDA | MATINS | MENJADOR | TARDAS
    vivac?: boolean;
}

export interface ParsedRow {
    rowIndex: number;
    child: ParsedChild;
    family: ParsedFamily;
    medical: ParsedMedical;
    weekEnrollments: ParsedWeekEnrollment[];
    auth_photos: boolean;
    auth_outings: boolean;
    auth_leave_alone: boolean;
    payment_two_parts: boolean;
    scholarship: boolean;
}

export interface ImportPreview {
    weekColumns: WeekColumnInfo[];
    vivacColIndex: number | null;
    rows: ParsedRow[];
    totalRows: number;
    year: number;
}

// ─── Date helpers ───────────────────────────────────────────────────────────

function inferYear(months: number[]): number {
    // Summer camp block (e.g. June–August). Use the LATEST month of the range,
    // not the earliest: while the camp is running (say early July), the first
    // week's month (June) is already in the past, which would wrongly bump the
    // year to next year. As long as the last camp month hasn't passed yet this
    // year, the dates belong to the current year; only once the whole block is
    // over (Sept+) do we roll to next year.
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const lastMonth = Math.max(...months);
    return lastMonth >= currentMonth ? now.getFullYear() : now.getFullYear() + 1;
}

function parseExcelDate(val: unknown): string {
    if (!val) return '';
    if (typeof val === 'number') {
        const d = XLSX.SSF.parse_date_code(val);
        return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    }
    if (typeof val === 'string') {
        // ISO format possibly with spaces: "2015-11 -19" → "2015-11-19"
        const cleaned = val.replace(/\s/g, '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
        // DD/MM/YYYY or DD/MM/YY
        const parts = val.split('/');
        if (parts.length === 3) {
            const [d, m, y] = parts;
            return `${y.length === 2 ? '20' + y : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
        }
    }
    return '';
}

function parseBool(val: unknown): boolean {
    if (!val) return false;
    const s = String(val).toUpperCase().trim();
    return s === 'SI' || s === 'SÍ' || s === 'YES' || s === 'TRUE';
}

// ─── Service keyword mapping ─────────────────────────────────────────────────

const SERVICE_MAP: Array<{ keyword: string; code: string }> = [
    { keyword: 'ACOLLIDA', code: 'ACOLLIDA' },
    { keyword: 'MATÍ',     code: 'MATINS'   },
    { keyword: 'MATI',     code: 'MATINS'   },
    { keyword: 'MENJADOR', code: 'MENJADOR' },
    { keyword: 'TARDES',   code: 'TARDAS'   },
];

export function parseServicesFromCell(cellValue: string): string[] {
    const upper = cellValue.toUpperCase();
    const services: string[] = [];
    for (const { keyword, code } of SERVICE_MAP) {
        if (upper.includes(keyword) && !services.includes(code)) {
            services.push(code);
        }
    }
    return services;
}

// ─── Week column detection ───────────────────────────────────────────────────

const DATE_RANGE_RE = /(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})/;

function extractDateRange(text: string, year: number): { startDate: string; endDate: string } | null {
    const m = text.toUpperCase().match(DATE_RANGE_RE);
    if (!m) return null;
    const [, sd, sm, ed, em] = m.map(Number);
    return {
        startDate: `${year}-${String(sm).padStart(2, '0')}-${String(sd).padStart(2, '0')}`,
        endDate:   `${year}-${String(em).padStart(2, '0')}-${String(ed).padStart(2, '0')}`,
    };
}

// rows is passed so that when a header has no dates (e.g. IES Mollet format
// "MATÍ de 10 a 14.30h - SETMANA 1"), we can extract the date from the first
// non-empty cell value in that column (e.g. "SETMANA 1 :: 29/6 - 3/7").
export function detectWeekColumns(headers: unknown[], year: number, rows?: unknown[][]): WeekColumnInfo[] {
    const result: WeekColumnInfo[] = [];

    headers.forEach((raw, index) => {
        if (!raw) return;
        const header = String(raw);
        const upper = header.toUpperCase();
        if (!upper.includes('SETMANA')) return;

        // Try to extract dates from the header first
        let dates = extractDateRange(header, year);

        // Fallback: scan first non-empty cell values in this column
        if (!dates && rows) {
            for (let ri = 0; ri < rows.length && !dates; ri++) {
                const cellVal = String(rows[ri]?.[index] ?? '');
                if (cellVal) dates = extractDateRange(cellVal, year);
            }
        }

        if (!dates) return;

        // Center hint: text before "SETMANA" in the header
        const setmanaIdx = upper.indexOf('SETMANA');
        const centerHint = header.substring(0, setmanaIdx).replace(/[::]/g, '').trim() || null;

        result.push({ colIndex: index, header, centerHint, ...dates });
    });

    return result;
}

// Detect VIVAC column (special activity, not a week)
export function detectVivacColumn(headers: unknown[]): number | null {
    for (let i = 0; i < headers.length; i++) {
        if (headers[i] && String(headers[i]).toUpperCase().includes('VIVAC')) return i;
    }
    return null;
}

// ─── Camp auto-suggestion ────────────────────────────────────────────────────

export function suggestCampForColumn(
    col: WeekColumnInfo,
    camps: { id: string; name: string }[],
    weeks: { id: string; camp_id: string; start_date: string; end_date: string }[]
): string | null {
    // Camps that have a week matching these dates
    const matching = weeks
        .filter(w => w.start_date === col.startDate && w.end_date === col.endDate)
        .map(w => w.camp_id);
    const candidates = camps.filter(c => matching.includes(c.id));

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0].id;

    // Try to match center hint to camp name
    if (col.centerHint) {
        const hint = col.centerHint.toUpperCase();
        const words = hint.split(/\s+/).filter(w => w.length > 2);
        for (const camp of candidates) {
            const name = camp.name.toUpperCase();
            if (words.some(w => name.includes(w) || w.includes(name.split(' ')[0]))) {
                return camp.id;
            }
        }
    }

    return null;
}

// ─── Dynamic column lookup ───────────────────────────────────────────────────
// Finds first column index whose header contains any of the given keywords (case-insensitive).
// Returns -1 if none match. Using header names instead of fixed indices makes the parser
// robust against extra/missing columns between form versions (e.g., BOSC has an extra AFA
// question at index 10 that shifts every subsequent column by 1).

function findColBy(headers: unknown[], ...keywords: string[]): number {
    for (const kw of keywords) {
        const idx = headers.findIndex(h =>
            h != null && String(h).toUpperCase().includes(kw.toUpperCase())
        );
        if (idx !== -1) return idx;
    }
    return -1;
}

// ─── Main parse function ─────────────────────────────────────────────────────

export function parseGoogleFormsFile(file: ArrayBuffer): ImportPreview {
    const wb = XLSX.read(file, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[][];

    if (rows.length < 2) return { weekColumns: [], vivacColIndex: null, rows: [], totalRows: 0, year: new Date().getFullYear() };

    const headers = rows[0] as unknown[];

    // Resolve column indices dynamically from header names
    const col = {
        firstName:   findColBy(headers, 'NOM DEL MEU'),
        lastName:    findColBy(headers, 'COGNOMS DEL MEU'),
        birthDate:   findColBy(headers, 'DATA DE NAIXEMENT', 'NAIX'),
        school:      findColBy(headers, 'ESCOLA'),        // first match = school field (before week columns)
        grade:       findColBy(headers, 'CURS'),
        contactName: findColBy(headers, 'NOM I COGNOMS DEL PARE'),
        address:     findColBy(headers, "ADREÇA"),        // first match = physical address (before ADREÇA ELECTRÒNICA)
        city:        findColBy(headers, 'MUNICIPI', 'POBLACIÓ'),
        phone1:      findColBy(headers, 'TELÈFON 1', 'TELF1'),
        phone2:      findColBy(headers, 'TELÈFON 2', 'TELF2'),
        email1:      findColBy(headers, 'ADREÇA ELECTRÒNICA 1', 'ELECTRÒNICA 1', 'MAIL 1'),
        email2:      findColBy(headers, 'ADREÇA ELECTRÒNICA 2', 'ELECTRÒNICA 2', 'MAIL 2'),
        pickups:     findColBy(headers, 'SI LA RECOLLIDA NO LA FA'),
        illness:     findColBy(headers, 'MALALTIA'),
        meds:        findColBy(headers, 'MEDICAMENT'),
        allergies:   findColBy(headers, 'AL·LÈRGIA', 'AL.LÈRGIA', 'ALLÈRGIA', 'LÈRGIA'),
        vaccines:    findColBy(headers, 'VACUNES'),
        notes:       findColBy(headers, 'COMENTARI'),
        tshirt:      findColBy(headers, 'TALLA DE SAMARRETA', 'TALLA'),
        authPhotos:  findColBy(headers, 'FOTOGRAFIES'),
        authOutings: findColBy(headers, 'SORTIDES FORA', 'SORTIDES'),
        authLeave:   findColBy(headers, 'MARXAR SOL'),
        payment:     findColBy(headers, 'DUES PARTS', 'ABONARÉ'),
        scholarship: findColBy(headers, 'BECA'),
    };

    // Infer year from month numbers in week headers
    const months: number[] = [];
    headers.forEach(h => {
        if (!h) return;
        const m = String(h).toUpperCase().match(/(\d{1,2})\/(\d{1,2})\s*-/);
        if (m) months.push(parseInt(m[2]));
    });
    const year = months.length ? inferYear(months) : new Date().getFullYear();

    const weekColumns = detectWeekColumns(headers, year, rows.slice(1));
    const vivacColIndex = detectVivacColumn(headers);

    const parsedRows: ParsedRow[] = [];
    const fnIdx = col.firstName >= 0 ? col.firstName : 4;

    for (let ri = 1; ri < rows.length; ri++) {
        const r = rows[ri] as unknown[];
        if (!r?.[fnIdx]) continue; // skip if no child first name

        const weekEnrollments: ParsedWeekEnrollment[] = [];

        for (const wCol of weekColumns) {
            const cellVal = r[wCol.colIndex];
            if (!cellVal) continue;
            // Try services from cell value first; if empty, try column header
            // (IES Mollet format: service is in header "MATÍ de 10 a 14.30h - SETMANA 1",
            //  cell only contains week info "SETMANA 1 :: 29/6 - 3/7")
            let services = parseServicesFromCell(String(cellVal));
            if (services.length === 0) services = parseServicesFromCell(wCol.header);
            if (services.length === 0) continue;

            const we: ParsedWeekEnrollment = { colIndex: wCol.colIndex, services };

            // Check VIVAC for this week (week starting 13/7)
            if (vivacColIndex !== null && wCol.startDate.endsWith('-07-13')) {
                const vivacVal = r[vivacColIndex];
                if (vivacVal) {
                    const v = String(vivacVal).toUpperCase();
                    we.vivac = v === 'SI' || v === 'SÍ';
                }
            }

            weekEnrollments.push(we);
        }

        const get = (idx: number) => idx >= 0 ? r[idx] : undefined;

        const allergiesRaw = String(get(col.allergies) ?? '').trim();
        const medsRaw      = String(get(col.meds)      ?? '').trim();
        const illnessRaw   = String(get(col.illness)   ?? '').trim();

        const isNegative = (s: string) => ['NO', 'CAP', ''].includes(s.toUpperCase().trim());

        parsedRows.push({
            rowIndex: ri,
            child: {
                first_name:  String(get(col.firstName)  ?? '').trim(),
                last_name:   String(get(col.lastName)   ?? '').trim(),
                birth_date:  parseExcelDate(get(col.birthDate)),
                school:      String(get(col.school)     ?? '').trim(),
                grade:       String(get(col.grade)      ?? '').trim().slice(0, 20),
                tshirt_size: String(get(col.tshirt)     ?? '').trim().slice(0, 20),
                notes:       String(get(col.notes)      ?? '').trim(),
            },
            family: {
                primary_contact_name:         String(get(col.contactName) ?? '').trim(),
                primary_contact_relationship: 'tutor',
                // r[1] is always the Google account email — fallback if ADREÇA ELECTRÒNICA 1 is empty
                email:               (String(get(col.email1) ?? '').trim().toLowerCase()) || String(r[1] ?? '').trim().toLowerCase(),
                email_secondary:     String(get(col.email2)     ?? '').trim().toLowerCase(),
                phone1:              String(get(col.phone1)     ?? '').replace(/\s/g, ''),
                phone2:              String(get(col.phone2)     ?? '').replace(/\s/g, ''),
                address:             String(get(col.address)    ?? '').trim(),
                city:                String(get(col.city)       ?? '').trim(),
                authorized_pickups_raw: String(get(col.pickups) ?? '').trim(),
            },
            medical: {
                allergies:               isNegative(allergiesRaw) ? [] : [allergiesRaw],
                medications:             isNegative(medsRaw)      ? [] : [medsRaw],
                has_chronic_illness:     !isNegative(illnessRaw),
                chronic_illness_details: isNegative(illnessRaw) ? '' : illnessRaw,
                vaccinations_complete:   parseBool(get(col.vaccines)),
            },
            weekEnrollments,
            auth_photos:       parseBool(get(col.authPhotos)),
            auth_outings:      parseBool(get(col.authOutings)),
            auth_leave_alone:  parseBool(get(col.authLeave)),
            payment_two_parts: parseBool(get(col.payment)),
            scholarship:       parseBool(get(col.scholarship)),
        });
    }

    return { weekColumns, vivacColIndex, rows: parsedRows, totalRows: parsedRows.length, year };
}
