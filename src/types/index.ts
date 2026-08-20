// =====================================================
// Llumya — Tipos alineados 1:1 con schema.sql
// Los enums coinciden exactamente con los pg_enum.
// =====================================================

// ---------------------
// ENUMS
// ---------------------

export type UserRole =
    | 'super_admin'
    | 'admin'
    | 'coordinator'
    | 'monitor'
    | 'kitchen_staff'
    | 'driver'
    | 'parent'
    | 'viewer';

/** Los cinco pilares de Llumya + servicios auxiliares + plataforma online (fase 2). */
export type ActivityType =
    | 'extraescolar'
    | 'animacion'
    | 'evento'
    | 'casal'
    | 'taller'
    | 'juego'
    | 'servicio'
    | 'online_course';

export type BillingMode = 'monthly' | 'quarterly' | 'one_off' | 'per_session' | 'free';

export type CourseStatus = 'draft' | 'open' | 'active' | 'closed' | 'archived';

export type GroupStatus = 'draft' | 'open' | 'full' | 'running' | 'cancelled' | 'finished';

export type EnrollmentStatus =
    | 'pending'
    | 'approved'
    | 'confirmed'
    | 'active'
    | 'waitlist'
    | 'cancelled'
    | 'completed';

export type EnrollmentRequestStatus =
    | 'draft'
    | 'submitted'
    | 'under_review'
    | 'approved'
    | 'rejected'
    | 'converted';

export type AttendanceStatus =
    | 'pending'
    | 'present'
    | 'absent'
    | 'late'
    | 'excused'
    | 'early_pickup';

export type PaymentStatus =
    | 'pending'
    | 'partial'
    | 'paid'
    | 'overdue'
    | 'refunded'
    | 'cancelled'
    | 'failed';

export type PaymentMethod =
    | 'cash'
    | 'card'
    | 'transfer'
    | 'direct_debit'
    | 'bizum'
    | 'stripe'
    | 'other';

export type IncidentType =
    | 'injury'
    | 'illness'
    | 'behavior'
    | 'conflict'
    | 'allergy_reaction'
    | 'lost_item'
    | 'property_damage'
    | 'other';

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export type IncidentStatus = 'reported' | 'investigating' | 'resolved' | 'closed';

export type AlertType =
    | 'attendance'
    | 'medical'
    | 'payment'
    | 'capacity'
    | 'staff'
    | 'incident'
    | 'document'
    | 'enrollment'
    | 'system';

export type AlertPriority = 'low' | 'medium' | 'high' | 'critical';

export type AlertStatus = 'active' | 'acknowledged' | 'assigned' | 'resolved' | 'dismissed';

export type CommunicationType =
    | 'announcement'
    | 'message'
    | 'absence'
    | 'incident_report'
    | 'reminder'
    | 'invoice'
    | 'newsletter';

export type CommunicationDirection = 'inbound' | 'outbound';

export type CommunicationStatus = 'draft' | 'scheduled' | 'sent' | 'delivered' | 'read' | 'failed';

export type NotificationChannel = 'in_app' | 'email' | 'sms' | 'push' | 'whatsapp';

export type NotificationType =
    | 'alert'
    | 'incident'
    | 'communication'
    | 'payment'
    | 'attendance'
    | 'enrollment'
    | 'document'
    | 'system';

export type DocumentType =
    | 'authorization'
    | 'medical_certificate'
    | 'id_card'
    | 'health_card'
    | 'photo'
    | 'bank_mandate'
    | 'scholarship'
    | 'invoice'
    | 'receipt'
    | 'other';

export type DocumentStatus = 'requested' | 'uploaded' | 'approved' | 'rejected' | 'expired';

export type PickupRequestStatus = 'pending' | 'approved' | 'rejected' | 'completed';

export type EventType = 'outing' | 'party' | 'workshop' | 'show' | 'meeting' | 'training' | 'other';

export type TransportType = 'bus' | 'van' | 'walking' | 'other';

export type TransportStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'delayed';

export type MaterialType =
    | 'sports'
    | 'crafts'
    | 'games'
    | 'tech'
    | 'furniture'
    | 'safety'
    | 'office'
    | 'other';

export type MaterialStatus = 'available' | 'in_use' | 'damaged' | 'lost' | 'maintenance' | 'retired';

/** Día ISO: 1 = lunes … 7 = domingo. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

// ---------------------
// profiles → User
// ---------------------
export interface User {
    id: string;
    organization_id?: string;
    role: UserRole;
    full_name: string;
    first_name?: string;
    last_name?: string;
    dni?: string;
    birth_date?: string;
    gender?: string;
    email?: string;
    phone?: string;
    phone_secondary?: string;
    address?: string;
    city?: string;
    postal_code?: string;
    avatar_url?: string;
    bio?: string;
    language?: string;
    timezone?: string;
    notification_preferences?: {
        email: boolean;
        push: boolean;
        sms: boolean;
        in_app: boolean;
    };
    settings?: Record<string, unknown>;
    last_login_at?: string;
    is_active: boolean;
    email_verified?: boolean;
    phone_verified?: boolean;
    created_at: string;
    updated_at?: string;
}

// ---------------------
// organizations → Organization
// ---------------------
export interface Organization {
    id: string;
    name: string;
    slug: string;
    legal_name?: string;
    tax_id?: string;
    contact_email?: string;
    contact_phone?: string;
    website?: string;
    address?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
    logo_url?: string;
    primary_color?: string;
    secondary_color?: string;
    settings?: Record<string, unknown>;
    business_hours?: Record<string, unknown>;
    invoice_prefix?: string;
    next_invoice_number?: number;
    tax_rate?: number;
    is_active: boolean;
    subscription_tier?: string;
    subscription_expires_at?: string;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// courses → Course (curso escolar, ej. "2026-2027")
// ---------------------
export interface Course {
    id: string;
    organization_id: string;
    name: string;
    year_start: number;
    year_end: number;
    start_date: string;
    end_date: string;
    description?: string;
    status: CourseStatus;
    enrollment_opens_at?: string;
    enrollment_closes_at?: string;
    is_current: boolean;
    settings?: Record<string, unknown>;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// centers → Center
// A diferencia de camps en campmanager, el centro cuelga directamente de la
// organización (no del curso), por lo que SÍ tiene organization_id y se puede
// filtrar con .eq('organization_id', ...) sin problemas de RLS anidada.
// ---------------------
export interface Center {
    id: string;
    organization_id: string;
    code?: string;
    name: string;
    description?: string;
    center_type?: string;
    address?: string;
    city?: string;
    postal_code?: string;
    contact_name?: string;
    contact_email?: string;
    contact_phone?: string;
    coordinator_staff_id?: string;
    capacity?: number;
    age_min: number;
    age_max: number;
    opening_time?: string;
    closing_time?: string;
    settings?: Record<string, unknown>;
    cover_image_url?: string;
    gallery_urls?: string[];
    notes?: string;
    is_active: boolean;
    is_published: boolean;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// billing_periods → BillingPeriod (mes o trimestre del curso)
// ---------------------
export interface BillingPeriod {
    id: string;
    course_id: string;
    period_number: number;
    name: string;
    year: number;
    month?: number;
    quarter?: number;
    start_date: string;
    end_date: string;
    billing_date?: string;
    due_date?: string;
    is_closed: boolean;
    closed_at?: string;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// activities → Activity (catálogo global de Llumya)
// ---------------------
export interface Activity {
    id: string;
    organization_id: string;
    code: string;
    name: string;
    short_name?: string;
    description?: string;
    type: ActivityType;
    category?: string;
    age_min: number;
    age_max: number;
    grades?: string;
    billing_mode: BillingMode;
    default_price_month: number;
    default_price_quarter: number;
    default_price_session: number;
    default_price_one_off: number;
    enrollment_fee: number;
    default_duration_minutes: number;
    default_sessions_per_week: number;
    min_participants: number;
    max_participants: number;
    requires_materials: boolean;
    materials_included: boolean;
    materials_notes?: string;
    requires_booking: boolean;
    requires_authorization: boolean;
    provider?: string;
    icon?: string;
    color?: string;
    cover_image_url?: string;
    sort_order: number;
    is_active: boolean;
    is_visible: boolean;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// activity_groups → ActivityGroup
// Instancia de una actividad en un centro durante un curso. Es la unidad a la
// que se inscriben los niños: tiene horario, aforo, monitor y precio propios.
// ---------------------
export interface ActivityGroup {
    id: string;
    organization_id: string;
    activity_id: string;
    center_id: string;
    course_id: string;
    name: string;
    description?: string;
    status: GroupStatus;
    weekdays: Weekday[];
    time_start?: string;
    time_end?: string;
    schedule_overrides?: Record<string, { start: string; end: string }>;
    room?: string;
    start_date?: string;
    end_date?: string;
    age_min?: number;
    age_max?: number;
    grades?: string;
    max_capacity?: number;
    min_capacity?: number;
    current_enrollment: number;
    waitlist_count: number;
    billing_mode?: BillingMode;
    price_month?: number;
    price_quarter?: number;
    price_session?: number;
    price_one_off?: number;
    enrollment_fee?: number;
    color?: string;
    notes?: string;
    internal_notes?: string;
    is_published: boolean;
    created_at?: string;
    updated_at?: string;
}

/** Resultado de deploy_activity_to_centers(). */
export interface DeployActivityResult {
    center_id: string;
    activity_group_id: string;
    created: boolean;
}

/** Resultado de withdraw_activity_from_centers(). */
export interface WithdrawActivityResult {
    activity_group_id: string;
    center_id: string;
    action: 'deleted' | 'cancelled' | 'skipped';
    active_enrollments: number;
}

// ---------------------
// children → Child
// La relación con familias va por la tabla puente children_families.
// ---------------------
export interface Child {
    id: string;
    organization_id: string;
    center_id?: string;
    first_name: string;
    last_name: string;
    birth_date: string;
    gender?: string;
    nationality?: string;
    dni?: string;
    health_card_number?: string;
    social_security_number?: string;
    school?: string;
    grade?: string;
    classroom?: string;
    photo_url?: string;
    tshirt_size?: string;
    shoe_size?: string;
    special_needs?: string;
    languages_spoken?: string[];
    notes?: string;
    internal_notes?: string;
    is_active: boolean;
    created_at: string;
    updated_at?: string;
    // Calculados (no están en la BD)
    full_name?: string;
    age?: number;
}

export interface ChildMedicalInfo {
    id: string;
    child_id: string;
    allergies?: string[];
    allergies_details?: string;
    allergy_severity?: string;
    medications?: string[];
    medications_details?: string;
    medication_schedule?: unknown[];
    medical_conditions?: string[];
    medical_conditions_details?: string;
    chronic_conditions?: string[];
    dietary_restrictions?: string[];
    dietary_preferences?: string;
    food_intolerances?: string[];
    vaccinations_complete: boolean;
    vaccination_details?: string;
    last_tetanus_date?: string;
    doctor_name?: string;
    doctor_phone?: string;
    doctor_email?: string;
    insurance_provider?: string;
    insurance_policy_number?: string;
    emergency_procedures?: string;
    epipen_required: boolean;
    inhaler_required: boolean;
    medical_notes?: string;
    last_medical_checkup?: string;
    medical_certificate_url?: string;
    medical_certificate_expires_at?: string;
    updated_at?: string;
}

// ---------------------
// families → Family
// Incluye los datos de domiciliación bancaria, imprescindibles para la
// cuota mensual y la generación de remesas SEPA.
// ---------------------
export interface Family {
    id: string;
    organization_id: string;
    primary_contact_name: string;
    primary_contact_relationship?: string;
    primary_contact_dni?: string;
    email?: string;
    email_secondary?: string;
    phone1?: string;
    phone2?: string;
    address?: string;
    city?: string;
    postal_code?: string;
    country?: string;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    emergency_contact_relationship?: string;
    iban?: string;
    bank_holder_name?: string;
    bank_holder_dni?: string;
    sepa_mandate_reference?: string;
    sepa_mandate_signed_at?: string;
    preferred_payment_method?: PaymentMethod;
    user_id?: string;
    portal_access_enabled: boolean;
    preferred_language?: string;
    preferred_contact_method?: string;
    notes?: string;
    internal_notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface ChildFamily {
    child_id: string;
    family_id: string;
    is_primary: boolean;
    relationship?: string;
    custody_rights: boolean;
    can_pickup: boolean;
    can_authorize_medical: boolean;
    created_at?: string;
}

export interface Sibling {
    child_id: string;
    sibling_id: string;
    relationship_type: string;
}

export interface AuthorizedPickup {
    id: string;
    child_id: string;
    name: string;
    dni?: string;
    relationship?: string;
    phone?: string;
    email?: string;
    photo_url?: string;
    authorized_days?: Weekday[];
    authorized_activity_ids?: string[];
    requires_password: boolean;
    notes?: string;
    is_active: boolean;
    verified_at?: string;
    verified_by?: string;
    created_at?: string;
    updated_at?: string;
}

export interface Authorization {
    id: string;
    child_id: string;
    type: string;
    granted: boolean;
    granted_at?: string;
    granted_by?: string;
    granted_by_family_id?: string;
    conditions?: string;
    valid_until?: string;
    document_url?: string;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// staff → Staff
// ---------------------
export interface Staff {
    id: string;
    organization_id: string;
    user_id?: string;
    full_name: string;
    first_name?: string;
    last_name?: string;
    dni?: string;
    birth_date?: string;
    email?: string;
    phone?: string;
    phone_secondary?: string;
    address?: string;
    city?: string;
    postal_code?: string;
    role: UserRole;
    employment_type?: string;
    contract_type?: string;
    start_date?: string;
    end_date?: string;
    hourly_rate?: number;
    monthly_salary?: number;
    certifications?: string[];
    training_completed?: unknown[];
    background_check_date?: string;
    background_check_status?: string;
    sex_offender_certificate_url?: string;
    sex_offender_certificate_date?: string;
    medical_certificate_url?: string;
    medical_certificate_expires_at?: string;
    availability?: Record<string, unknown>;
    max_hours_week?: number;
    skills?: string[];
    /** Actividades del catálogo que este monitor está capacitado para impartir. */
    qualified_activity_ids?: string[];
    languages_spoken?: string[];
    photo_url?: string;
    notes?: string;
    internal_notes?: string;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

/** Asignación de monitor a un grupo durante el curso (no por semana). */
export interface StaffAssignment {
    id: string;
    staff_id: string;
    activity_group_id: string;
    course_id: string;
    role?: string;
    is_lead: boolean;
    start_date?: string;
    end_date?: string;
    weekdays?: Weekday[];
    schedule_override?: Record<string, unknown>;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface StaffAvailability {
    id: string;
    staff_id: string;
    date: string;
    is_available: boolean;
    available_from?: string;
    available_until?: string;
    reason?: string;
    notes?: string;
    created_at?: string;
}

// ---------------------
// enrollments → Enrollment
// Un niño en un grupo de actividad durante un curso. Un mismo niño tiene
// tantas inscripciones como actividades haga.
// ---------------------
export interface Enrollment {
    id: string;
    organization_id: string;
    child_id: string;
    activity_group_id: string;
    center_id: string;
    course_id: string;
    status: EnrollmentStatus;
    start_date: string;
    end_date?: string;
    /** Si el niño no asiste todos los días del grupo. null = todos. */
    weekdays?: Weekday[];
    enrolled_at: string;
    approved_at?: string;
    confirmed_at?: string;
    cancelled_at?: string;
    completed_at?: string;
    cancellation_reason?: string;
    cancelled_by?: string;
    waitlist_position?: number;
    billing_mode: BillingMode;
    /** Precio congelado en el momento del alta. */
    unit_price: number;
    enrollment_fee: number;
    discount_percent: number;
    discount_amount: number;
    discount_codes?: string[];
    sibling_discount: boolean;
    scholarship_percent: number;
    scholarship_notes?: string;
    total_billed: number;
    amount_paid: number;
    amount_pending: number;
    special_requests?: string;
    notes?: string;
    internal_notes?: string;
    enrollment_source?: string;
    created_at?: string;
    updated_at?: string;
}

export interface EnrollmentRequest {
    id: string;
    organization_id: string;
    parent_first_name: string;
    parent_last_name: string;
    parent_email: string;
    parent_phone: string;
    parent_phone_secondary?: string;
    parent_dni?: string;
    parent_relationship?: string;
    address?: string;
    city?: string;
    postal_code?: string;
    iban?: string;
    child_first_name: string;
    child_last_name: string;
    child_birth_date: string;
    child_gender?: string;
    child_school?: string;
    child_grade?: string;
    child_photo_url?: string;
    allergies?: string[];
    allergies_details?: string;
    medications?: string[];
    medications_details?: string;
    medical_conditions?: string[];
    medical_conditions_details?: string;
    dietary_restrictions?: string[];
    vaccinations_complete: boolean;
    health_notes?: string;
    emergency_contacts?: unknown[];
    authorized_pickups?: unknown[];
    center_id?: string;
    course_id?: string;
    requested_group_ids?: string[];
    authorization_photos: boolean;
    authorization_outings: boolean;
    authorization_medical: boolean;
    authorization_rrss: boolean;
    authorization_leave_alone: boolean;
    parent_notes?: string;
    special_needs?: string;
    how_did_you_hear?: string;
    status: EnrollmentRequestStatus;
    submission_step: number;
    submitted_at?: string;
    reviewed_by?: string;
    reviewed_at?: string;
    review_notes?: string;
    calculated_price?: number;
    child_id?: string;
    family_id?: string;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// daily_attendance → DailyAttendance
// Una fila por niño y día de sesión. A diferencia de campmanager no hay
// service_id: la sesión queda identificada por el grupo de actividad.
// ---------------------
export interface DailyAttendance {
    id: string;
    enrollment_id: string;
    activity_group_id: string;
    date: string;
    status: AttendanceStatus;
    check_in_at?: string;
    check_in_method?: string;
    checked_in_by?: string;
    check_out_at?: string;
    check_out_method?: string;
    checked_out_by?: string;
    picked_up_by_name?: string;
    picked_up_by_relationship?: string;
    picked_up_by_dni?: string;
    pickup_authorized?: boolean;
    is_billable: boolean;
    notes?: string;
    internal_notes?: string;
    local_id?: string;
    synced_at?: string;
    device_id?: string;
    sync_version?: number;
    created_at?: string;
    updated_at?: string;
}

export interface AbsenceNotification {
    id: string;
    child_id: string;
    enrollment_id: string;
    start_date: string;
    end_date: string;
    reason?: string;
    is_medical: boolean;
    requires_justification: boolean;
    justification_document_url?: string;
    notified_by_family_id?: string;
    communication_id?: string;
    requires_approval: boolean;
    approved_by?: string;
    approved_at?: string;
    approval_notes?: string;
    is_active: boolean;
    created_at: string;
    updated_at?: string;
}

export interface PickupRequest {
    id: string;
    child_id: string;
    activity_group_id?: string;
    date: string;
    requested_pickup_time?: string;
    pickup_person_name?: string;
    pickup_person_relationship?: string;
    pickup_person_phone?: string;
    pickup_person_dni?: string;
    reason?: string;
    status: PickupRequestStatus;
    approved_by?: string;
    approved_at?: string;
    actual_pickup_time?: string;
    picked_up_by_staff?: string;
    requested_by_family_id?: string;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// FACTURACIÓN
// ---------------------

/**
 * Cargo de una inscripción en un periodo. Es la unidad que se factura.
 * Se genera con generate_period_charges(), que prorratea el primer y último
 * mes según las sesiones realmente cubiertas.
 */
export interface EnrollmentCharge {
    id: string;
    organization_id: string;
    enrollment_id: string;
    billing_period_id: string;
    invoice_id?: string;
    concept: string;
    charge_type: 'fee' | 'enrollment_fee' | 'material' | 'penalty' | 'adjustment';
    base_amount: number;
    prorate_factor: number;
    sessions_expected?: number;
    sessions_attended?: number;
    discount_amount: number;
    discount_reason?: string;
    scholarship_amount: number;
    amount: number;
    status: PaymentStatus;
    is_locked: boolean;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface InvoiceLineItem {
    charge_id?: string;
    concept: string;
    child?: string;
    quantity: number;
    unit_price: number;
    discount?: number;
    amount: number;
}

export interface Invoice {
    id: string;
    organization_id: string;
    family_id?: string;
    billing_period_id?: string;
    invoice_number: string;
    issue_date: string;
    due_date?: string;
    paid_date?: string;
    line_items: InvoiceLineItem[];
    subtotal: number;
    tax_rate: number;
    tax_amount: number;
    discount_amount: number;
    total: number;
    amount_paid: number;
    status: PaymentStatus;
    payment_method?: PaymentMethod;
    sepa_batch_id?: string;
    sepa_status?: string;
    pdf_url?: string;
    sent_at?: string;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface SepaBatch {
    id: string;
    organization_id: string;
    billing_period_id?: string;
    reference: string;
    collection_date: string;
    invoice_count: number;
    total_amount: number;
    status: 'draft' | 'generated' | 'submitted' | 'settled' | 'partial';
    xml_url?: string;
    generated_at?: string;
    submitted_at?: string;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface Payment {
    id: string;
    organization_id: string;
    invoice_id?: string;
    family_id?: string;
    enrollment_id?: string;
    amount: number;
    currency: string;
    method: PaymentMethod;
    reference?: string;
    transaction_id?: string;
    status: PaymentStatus;
    paid_at?: string;
    receipt_url?: string;
    receipt_number?: string;
    returned_at?: string;
    return_reason?: string;
    return_fee?: number;
    refunded_at?: string;
    refund_amount?: number;
    refund_reason?: string;
    notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface DiscountCode {
    id: string;
    organization_id: string;
    code: string;
    description?: string;
    discount_type: 'percent' | 'fixed';
    discount_value: number;
    applicable_to?: 'all' | 'activity' | 'center' | 'course';
    applicable_activity_ids?: string[];
    applicable_center_ids?: string[];
    max_uses?: number;
    current_uses: number;
    max_uses_per_family: number;
    valid_from?: string;
    valid_until?: string;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface DiscountCodeUsage {
    id: string;
    discount_code_id: string;
    enrollment_id: string;
    family_id?: string;
    discount_applied: number;
    used_at?: string;
}

/** Resultado de generate_period_charges(). */
export interface GenerateChargesResult {
    charges_created: number;
    charges_updated: number;
    total_amount: number;
}

/** Resultado de generate_period_invoices(). */
export interface GenerateInvoicesResult {
    invoices_created: number;
    total_amount: number;
}

// ---------------------
// INCIDENCIAS, ALERTAS, COMUNICACIONES
// ---------------------

export interface Incident {
    id: string;
    organization_id: string;
    child_id?: string;
    staff_id?: string;
    center_id?: string;
    activity_group_id?: string;
    date: string;
    time?: string;
    type: IncidentType;
    severity: IncidentSeverity;
    status: IncidentStatus;
    title: string;
    description: string;
    location?: string;
    witnesses?: string[];
    other_children_involved?: string[];
    immediate_actions_taken?: string;
    resolution?: string;
    follow_up_required: boolean;
    follow_up_notes?: string;
    reported_by?: string;
    resolved_by?: string;
    resolved_at?: string;
    parent_notified: boolean;
    parent_notified_at?: string;
    parent_notified_method?: string;
    parent_response?: string;
    attachments?: string[];
    medical_attention_required: boolean;
    medical_attention_given?: string;
    created_at: string;
    updated_at?: string;
}

export interface Alert {
    id: string;
    organization_id: string;
    type: AlertType;
    priority: AlertPriority;
    status: AlertStatus;
    child_id?: string;
    enrollment_id?: string;
    center_id?: string;
    activity_group_id?: string;
    staff_id?: string;
    incident_id?: string;
    date?: string;
    time?: string;
    title: string;
    message: string;
    recommended_action?: string;
    metadata?: Record<string, unknown>;
    created_by?: string;
    acknowledged_by?: string;
    acknowledged_at?: string;
    assigned_to?: string;
    resolved_by?: string;
    resolved_at?: string;
    resolution_notes?: string;
    dismissed_by?: string;
    dismissed_at?: string;
    dismissal_reason?: string;
    expires_at?: string;
    created_at: string;
    updated_at?: string;
}

export interface Communication {
    id: string;
    organization_id: string;
    type: CommunicationType;
    direction: CommunicationDirection;
    status: CommunicationStatus;
    from_user_id?: string;
    from_family_id?: string;
    from_name?: string;
    from_email?: string;
    from_phone?: string;
    to_user_id?: string;
    to_family_id?: string;
    to_role?: UserRole;
    to_center_id?: string;
    to_activity_group_id?: string;
    to_activity_id?: string;
    child_id?: string;
    enrollment_id?: string;
    incident_id?: string;
    date?: string;
    subject?: string;
    message: string;
    response?: string;
    responded_by?: string;
    responded_at?: string;
    channel?: NotificationChannel;
    scheduled_for?: string;
    sent_at?: string;
    delivered_at?: string;
    read_at?: string;
    failed_at?: string;
    failure_reason?: string;
    metadata?: Record<string, unknown>;
    created_at: string;
    updated_at?: string;
}

export interface AppNotification {
    id: string;
    organization_id: string;
    user_id?: string;
    family_id?: string;
    type?: NotificationType;
    channel: NotificationChannel;
    title: string;
    body: string;
    action_url?: string;
    action_label?: string;
    related_child_id?: string;
    related_alert_id?: string;
    related_incident_id?: string;
    related_communication_id?: string;
    status?: string;
    scheduled_for?: string;
    sent_at?: string;
    delivered_at?: string;
    read_at?: string;
    failed_at?: string;
    failure_reason?: string;
    metadata?: Record<string, unknown>;
    created_at?: string;
}

export interface PushSubscription {
    id: string;
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent?: string;
    created_at?: string;
}

// ---------------------
// DOCUMENTOS
// ---------------------

export interface DocumentTemplate {
    id: string;
    organization_id: string;
    name: string;
    description?: string;
    document_type: DocumentType;
    is_required: boolean;
    /** Vacío o ausente = aplica a todas las actividades. */
    applies_to_activity_ids?: string[];
    template_url?: string;
    instructions?: string;
    is_active: boolean;
    sort_order: number;
    created_at?: string;
    updated_at?: string;
}

export interface Document {
    id: string;
    organization_id: string;
    template_id?: string;
    family_id?: string;
    child_id?: string;
    enrollment_id?: string;
    enrollment_request_id?: string;
    document_type: DocumentType;
    document_name: string;
    file_url: string;
    file_size_kb?: number;
    mime_type?: string;
    status: DocumentStatus;
    uploaded_by?: string;
    reviewed_by?: string;
    reviewed_at?: string;
    review_notes?: string;
    expires_at?: string;
    metadata?: Record<string, unknown>;
    created_at?: string;
    updated_at?: string;
}

// ---------------------
// EVENTOS, MATERIAL, TRANSPORTE, CALENDARIO
// ---------------------

export interface SpecialDay {
    id: string;
    organization_id: string;
    /** null = afecta a todos los centros. */
    center_id?: string;
    date: string;
    name: string;
    type?: string;
    description?: string;
    has_special_schedule: boolean;
    schedule_details?: Record<string, unknown>;
    is_closed: boolean;
    created_at?: string;
}

export interface LlumyaEvent {
    id: string;
    organization_id: string;
    center_id?: string;
    activity_group_id?: string;
    course_id?: string;
    type: EventType;
    title: string;
    description?: string;
    date: string;
    start_time?: string;
    end_time?: string;
    all_day: boolean;
    location?: string;
    location_address?: string;
    max_participants?: number;
    current_participants: number;
    requires_authorization: boolean;
    requires_payment: boolean;
    price?: number;
    requires_transport: boolean;
    materials_needed?: string[];
    what_to_bring?: string;
    staff_assigned?: string[];
    is_published: boolean;
    is_cancelled: boolean;
    cancellation_reason?: string;
    cover_image_url?: string;
    gallery_urls?: string[];
    notes?: string;
    parent_info?: string;
    created_at?: string;
    updated_at?: string;
}

export interface InventoryItem {
    id: string;
    organization_id: string;
    center_id?: string;
    activity_id?: string;
    type: MaterialType;
    name: string;
    description?: string;
    sku?: string;
    barcode?: string;
    quantity_total: number;
    quantity_available: number;
    quantity_in_use: number;
    quantity_damaged: number;
    quantity_lost: number;
    minimum_stock: number;
    reorder_point?: number;
    location?: string;
    storage_location?: string;
    purchase_date?: string;
    purchase_price?: number;
    supplier?: string;
    status: MaterialStatus;
    condition_notes?: string;
    requires_maintenance: boolean;
    last_maintenance_date?: string;
    next_maintenance_date?: string;
    photo_url?: string;
    created_at?: string;
    updated_at?: string;
}

export interface InventoryMovement {
    id: string;
    item_id: string;
    type: string;
    quantity: number;
    moved_by?: string;
    moved_to_center?: string;
    moved_to_group?: string;
    moved_to_event?: string;
    from_location?: string;
    to_location?: string;
    reason?: string;
    notes?: string;
    created_at?: string;
}

export interface TransportRoute {
    id: string;
    organization_id: string;
    center_id?: string;
    name: string;
    description?: string;
    type: TransportType;
    vehicle_name?: string;
    vehicle_plate?: string;
    vehicle_capacity?: number;
    driver_id?: string;
    stops?: unknown[];
    departure_time?: string;
    estimated_duration_minutes?: number;
    operating_days?: Weekday[];
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface TransportTrip {
    id: string;
    route_id: string;
    date: string;
    scheduled_departure: string;
    status: TransportStatus;
    actual_departure_time?: string;
    estimated_arrival_time?: string;
    actual_arrival_time?: string;
    driver_id?: string;
    assistant_id?: string;
    passenger_count: number;
    has_incidents: boolean;
    incident_notes?: string;
    created_at?: string;
    updated_at?: string;
}

export interface TransportPassenger {
    id: string;
    trip_id: string;
    child_id: string;
    pickup_stop_index?: number;
    dropoff_stop_index?: number;
    picked_up: boolean;
    picked_up_at?: string;
    dropped_off: boolean;
    dropped_off_at?: string;
    notes?: string;
    created_at?: string;
}

// ---------------------
// MÉTRICAS Y AUDITORÍA
// ---------------------

export interface DailySnapshot {
    id: string;
    organization_id: string;
    center_id?: string;
    date: string;
    total_enrolled: number;
    total_present: number;
    total_absent: number;
    total_late: number;
    attendance_rate?: number;
    total_groups_running: number;
    total_staff: number;
    staff_present: number;
    staff_absent: number;
    total_incidents: number;
    high_severity_incidents: number;
    total_alerts: number;
    critical_alerts: number;
    payments_received: number;
    payments_pending: number;
    metadata?: Record<string, unknown>;
    created_at?: string;
}

export interface AuditLog {
    id: string;
    organization_id?: string;
    user_id?: string;
    user_email?: string;
    user_role?: UserRole;
    action: string;
    table_name: string;
    record_id?: string;
    old_data?: Record<string, unknown>;
    new_data?: Record<string, unknown>;
    changes?: Record<string, unknown>;
    ip_address?: string;
    user_agent?: string;
    device_type?: string;
    location?: string;
    metadata?: Record<string, unknown>;
    created_at?: string;
}

// ---------------------
// VISTAS COMPUESTAS (no son tablas — se arman en cliente)
// ---------------------

/** Grupo con su actividad y centro resueltos, para listados y selects. */
export interface ActivityGroupDetail extends ActivityGroup {
    activity?: Activity;
    center?: Center;
    monitors?: Staff[];
}

/** Inscripción con el niño y el grupo resueltos, para pasar lista. */
export interface EnrollmentDetail extends Enrollment {
    child?: Child;
    group?: ActivityGroupDetail;
    attendance?: DailyAttendance;
}
