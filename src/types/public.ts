import type { ActivityType, BillingMode, Weekday } from './index';

/**
 * Fila de la vista `public_offering`: la oferta publicada del curso actual,
 * ya cruzada con actividad, centro y curso. Es lo único que el portal
 * público lee de la base de datos.
 */
export interface PublicOffering {
    group_id: string;
    group_name: string;
    weekdays: Weekday[];
    time_start: string | null;
    time_end: string | null;
    max_capacity: number | null;
    current_enrollment: number;
    price_month: number | null;
    billing_mode: BillingMode;
    age_min: number | null;
    age_max: number | null;
    color: string | null;
    activity_id: string;
    activity_name: string;
    activity_description: string | null;
    activity_type: ActivityType;
    /** Foto de cabecera. Puede faltar: la tarjeta muestra un marcador. */
    activity_cover_image_url: string | null;
    category: string | null;
    center_id: string;
    center_name: string;
    center_city: string | null;
    course_id: string;
    course_name: string;
}
