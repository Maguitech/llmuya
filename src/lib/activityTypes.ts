import type { ActivityType, BillingMode, Weekday } from '../types';

/**
 * Los cinco pilares de Llumya tal como aparecen en el logotipo, más los dos
 * tipos internos. El color de cada pilar es el de su icono en la marca y se
 * usa como color por defecto de la actividad en toda la aplicación.
 */
export const ACTIVITY_TYPES: Record<
    ActivityType,
    { label: string; labelCa: string; color: string; bg: string; text: string; icon: string }
> = {
    extraescolar: {
        label: 'Extraescolar',
        labelCa: 'Extraescolar',
        color: '#3aa8a0',
        bg: 'bg-teal-50',
        text: 'text-teal-700',
        icon: 'Send',
    },
    animacion: {
        label: 'Animación',
        labelCa: 'Animació',
        color: '#ef6b4f',
        bg: 'bg-orange-50',
        text: 'text-orange-700',
        icon: 'PartyPopper',
    },
    evento: {
        label: 'Evento',
        labelCa: 'Esdeveniment',
        color: '#8b6bb1',
        bg: 'bg-purple-50',
        text: 'text-purple-700',
        icon: 'Flag',
    },
    casal: {
        label: 'Casal y colonias',
        labelCa: 'Casal i colònies',
        color: '#8fb03e',
        bg: 'bg-lime-50',
        text: 'text-lime-700',
        icon: 'Leaf',
    },
    taller: {
        label: 'Taller',
        labelCa: 'Taller',
        color: '#f5b83d',
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        icon: 'Sun',
    },
    juego: {
        label: 'Juego',
        labelCa: 'Joc',
        color: '#f5b83d',
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        icon: 'Dices',
    },
    servicio: {
        label: 'Servicio',
        labelCa: 'Servei',
        color: '#1e3a5f',
        bg: 'bg-slate-100',
        text: 'text-slate-700',
        icon: 'Clock',
    },
    online_course: {
        label: 'Curso online',
        labelCa: 'Curs en línia',
        color: '#3aa8a0',
        bg: 'bg-teal-50',
        text: 'text-teal-700',
        icon: 'Monitor',
    },
};

/** Tipos ofertables hoy. `online_course` queda fuera hasta la fase 2. */
export const OFFERED_ACTIVITY_TYPES: ActivityType[] = [
    'extraescolar',
    'animacion',
    'evento',
    'casal',
    'taller',
    'juego',
    'servicio',
];

export const BILLING_MODES: Record<BillingMode, { label: string; suffix: string }> = {
    monthly: { label: 'Cuota mensual', suffix: '/mes' },
    quarterly: { label: 'Cuota trimestral', suffix: '/trim.' },
    one_off: { label: 'Pago único', suffix: '' },
    per_session: { label: 'Por sesión', suffix: '/sesión' },
    free: { label: 'Gratuita', suffix: '' },
};

/** Índice 0 no se usa: los días son ISO (1 = lunes). */
export const WEEKDAY_LABELS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const WEEKDAY_SHORT = ['', 'L', 'M', 'X', 'J', 'V', 'S', 'D'];

export const SCHOOL_WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5];

/** "L, X" a partir de [1, 3]. */
export function formatWeekdays(days?: Weekday[] | null): string {
    if (!days || days.length === 0) return '—';
    return [...days].sort((a, b) => a - b).map((d) => WEEKDAY_SHORT[d]).join(', ');
}

/** "17:00 – 18:00" a partir de dos horas de Postgres ("17:00:00"). */
export function formatTimeRange(start?: string | null, end?: string | null): string {
    if (!start && !end) return '—';
    const trim = (t?: string | null) => (t ? t.slice(0, 5) : '');
    return end ? `${trim(start)} – ${trim(end)}` : trim(start);
}

export function formatPrice(amount?: number | null, mode: BillingMode = 'monthly'): string {
    if (amount === null || amount === undefined) return '—';
    const formatted = new Intl.NumberFormat('es-ES', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
    }).format(amount);
    return `${formatted}${BILLING_MODES[mode].suffix}`;
}
