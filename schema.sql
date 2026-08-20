-- ═══════════════════════════════════════════════════════════════════════════
-- LLUMYA — Gestión de actividades extraescolares
-- Esquema completo. Ejecutar sobre un proyecto Supabase vacío.
-- Adaptado de campmanager (campamentos de verano) → extraescolares en centros.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. ENUMS
-- ───────────────────────────────────────────────────────────────────────────

CREATE TYPE user_role AS ENUM (
  'super_admin', 'admin', 'coordinator', 'monitor',
  'kitchen_staff', 'driver', 'parent', 'viewer'
);

-- Tipos de oferta de Llumya. 'online_course' queda reservado para la
-- plataforma educativa online (fase posterior).
CREATE TYPE activity_type AS ENUM (
  'extraescolar',   -- actividad semanal recurrente durante el curso
  'animacion',      -- animación de fiestas
  'evento',         -- evento puntual
  'casal',          -- casal de Navidad / Semana Santa / verano
  'taller',         -- taller monográfico
  'juego',          -- juegos / ludoteca
  'servicio',       -- acogida matinal, comedor, permanencias
  'online_course'   -- reservado: plataforma educativa online
);

CREATE TYPE billing_mode AS ENUM (
  'monthly',        -- cuota mensual (modo por defecto en extraescolares)
  'quarterly',      -- cuota trimestral
  'one_off',        -- pago único (evento, taller, animación)
  'per_session',    -- por sesión suelta
  'free'
);

CREATE TYPE course_status     AS ENUM ('draft', 'open', 'active', 'closed', 'archived');
CREATE TYPE group_status      AS ENUM ('draft', 'open', 'full', 'running', 'cancelled', 'finished');
CREATE TYPE enrollment_status AS ENUM ('pending', 'approved', 'confirmed', 'active', 'waitlist', 'cancelled', 'completed');
CREATE TYPE enrollment_request_status AS ENUM ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'converted');
CREATE TYPE attendance_status AS ENUM ('pending', 'present', 'absent', 'late', 'excused', 'early_pickup');
CREATE TYPE payment_status    AS ENUM ('pending', 'partial', 'paid', 'overdue', 'refunded', 'cancelled', 'failed');
CREATE TYPE payment_method    AS ENUM ('cash', 'card', 'transfer', 'direct_debit', 'bizum', 'stripe', 'other');
CREATE TYPE incident_type     AS ENUM ('injury', 'illness', 'behavior', 'conflict', 'allergy_reaction', 'lost_item', 'property_damage', 'other');
CREATE TYPE incident_severity AS ENUM ('low', 'medium', 'high', 'critical');
CREATE TYPE incident_status   AS ENUM ('reported', 'investigating', 'resolved', 'closed');
CREATE TYPE alert_type        AS ENUM ('attendance', 'medical', 'payment', 'capacity', 'staff', 'incident', 'document', 'enrollment', 'system');
CREATE TYPE alert_priority    AS ENUM ('low', 'medium', 'high', 'critical');
CREATE TYPE alert_status      AS ENUM ('active', 'acknowledged', 'assigned', 'resolved', 'dismissed');
CREATE TYPE communication_type      AS ENUM ('announcement', 'message', 'absence', 'incident_report', 'reminder', 'invoice', 'newsletter');
CREATE TYPE communication_direction AS ENUM ('inbound', 'outbound');
CREATE TYPE communication_status    AS ENUM ('draft', 'scheduled', 'sent', 'delivered', 'read', 'failed');
CREATE TYPE communication_channel   AS ENUM ('in_app', 'email', 'sms', 'push', 'whatsapp');
CREATE TYPE notification_type       AS ENUM ('alert', 'incident', 'communication', 'payment', 'attendance', 'enrollment', 'document', 'system');
CREATE TYPE document_type   AS ENUM ('authorization', 'medical_certificate', 'id_card', 'health_card', 'photo', 'bank_mandate', 'scholarship', 'invoice', 'receipt', 'other');
CREATE TYPE document_status AS ENUM ('requested', 'uploaded', 'approved', 'rejected', 'expired');
CREATE TYPE material_status AS ENUM ('available', 'in_use', 'damaged', 'lost', 'maintenance', 'retired');
CREATE TYPE material_type   AS ENUM ('sports', 'crafts', 'games', 'tech', 'furniture', 'safety', 'office', 'other');
CREATE TYPE event_type      AS ENUM ('outing', 'party', 'workshop', 'show', 'meeting', 'training', 'other');
CREATE TYPE transport_type  AS ENUM ('bus', 'van', 'walking', 'other');
CREATE TYPE transport_status        AS ENUM ('scheduled', 'in_progress', 'completed', 'cancelled', 'delayed');
CREATE TYPE pickup_request_status   AS ENUM ('pending', 'approved', 'rejected', 'completed');

-- ───────────────────────────────────────────────────────────────────────────
-- 2. ORGANIZACIÓN Y USUARIOS
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name varchar NOT NULL,
  slug varchar NOT NULL UNIQUE,
  legal_name varchar,
  tax_id varchar,
  contact_email varchar,
  contact_phone varchar,
  website varchar,
  address text,
  city varchar,
  state varchar,
  postal_code varchar,
  country varchar DEFAULT 'España',
  location geography(Point,4326),
  logo_url text,
  primary_color varchar DEFAULT '#7c3aed',
  secondary_color varchar DEFAULT '#f59e0b',
  settings jsonb DEFAULT '{}'::jsonb,
  business_hours jsonb DEFAULT '{}'::jsonb,
  invoice_prefix varchar DEFAULT 'LLU',
  next_invoice_number integer DEFAULT 1,
  tax_rate numeric DEFAULT 0,
  is_active boolean DEFAULT true,
  subscription_tier varchar DEFAULT 'basic',
  subscription_expires_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations(id),
  role user_role NOT NULL DEFAULT 'viewer',
  full_name varchar NOT NULL,
  first_name varchar,
  last_name varchar,
  dni varchar,
  birth_date date,
  gender varchar,
  email varchar,
  phone varchar,
  phone_secondary varchar,
  address text,
  city varchar,
  postal_code varchar,
  avatar_url text,
  bio text,
  language varchar DEFAULT 'es',
  timezone varchar DEFAULT 'Europe/Madrid',
  notification_preferences jsonb DEFAULT '{"sms": false, "push": true, "email": true, "in_app": true}'::jsonb,
  settings jsonb DEFAULT '{}'::jsonb,
  last_login_at timestamptz,
  last_login_ip inet,
  failed_login_attempts integer DEFAULT 0,
  account_locked_until timestamptz,
  is_active boolean DEFAULT true,
  email_verified boolean DEFAULT false,
  phone_verified boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. CURSO ESCOLAR, CENTROS Y PERIODOS DE FACTURACIÓN
--    (campmanager: seasons → courses, camps → centers, weeks → billing_periods)
-- ───────────────────────────────────────────────────────────────────────────

-- Curso escolar: "2026-2027"
CREATE TABLE public.courses (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name varchar NOT NULL,
  year_start integer NOT NULL,
  year_end integer NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  description text,
  status course_status DEFAULT 'draft',
  enrollment_opens_at timestamptz,
  enrollment_closes_at timestamptz,
  is_current boolean DEFAULT false,
  settings jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX courses_one_current_per_org
  ON public.courses (organization_id) WHERE is_current;

-- Centro: colegio / instalación donde Llumya imparte actividades.
-- A diferencia de campmanager, el centro NO cuelga del curso: es permanente
-- y se le asignan actividades curso a curso. Lleva organization_id directo,
-- lo que evita el "gotcha" de RLS anidada de camps → seasons.
CREATE TABLE public.centers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code varchar,
  name varchar NOT NULL,
  description text,
  center_type varchar DEFAULT 'escuela',   -- escuela | instituto | ampa | municipal | propio
  address text,
  city varchar,
  postal_code varchar,
  coordinates geography(Point,4326),
  contact_name varchar,
  contact_email varchar,
  contact_phone varchar,
  -- Referente de Llumya en el centro
  coordinator_staff_id uuid,
  capacity integer,
  age_min integer DEFAULT 3,
  age_max integer DEFAULT 16,
  opening_time time,
  closing_time time,
  settings jsonb DEFAULT '{}'::jsonb,
  cover_image_url text,
  gallery_urls text[],
  notes text,
  is_active boolean DEFAULT true,
  is_published boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (organization_id, code)
);

-- Periodos de facturación del curso (meses: oct-2026, nov-2026, …).
-- Sustituye a `weeks`. Se generan automáticamente al crear el curso.
CREATE TABLE public.billing_periods (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  period_number integer NOT NULL,           -- 1..N dentro del curso
  name varchar NOT NULL,                    -- "Octubre 2026"
  year integer NOT NULL,
  month integer,                            -- 1-12 (null si es trimestral)
  quarter integer,                          -- 1-3 (null si es mensual)
  start_date date NOT NULL,
  end_date date NOT NULL,
  billing_date date,                        -- fecha de emisión del recibo
  due_date date,                            -- fecha de cargo/vencimiento
  is_closed boolean DEFAULT false,
  closed_at timestamptz,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (course_id, period_number)
);

-- Días sin actividad (festivos, puentes, cierre de centro)
CREATE TABLE public.special_days (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  center_id uuid REFERENCES public.centers(id) ON DELETE CASCADE,  -- null = todos los centros
  date date NOT NULL,
  name varchar NOT NULL,
  type varchar,                             -- festivo | puente | jornada_intensiva | otro
  description text,
  has_special_schedule boolean DEFAULT false,
  schedule_details jsonb DEFAULT '{}'::jsonb,
  is_closed boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 4. CATÁLOGO DE ACTIVIDADES Y GRUPOS POR CENTRO
--    Núcleo del cambio de dominio: catálogo global + instancias por centro.
-- ───────────────────────────────────────────────────────────────────────────

-- Catálogo global de Llumya. Una fila por actividad ofertable
-- (Robótica, Inglés, Fútbol, Animación de cumpleaños, Casal de Navidad…).
CREATE TABLE public.activities (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code varchar NOT NULL,
  name varchar NOT NULL,
  short_name varchar,
  description text,
  type activity_type NOT NULL DEFAULT 'extraescolar',
  category varchar,                          -- deportiva | artistica | idiomas | tecnologia | …
  age_min integer DEFAULT 3,
  age_max integer DEFAULT 16,
  grades varchar,                            -- "P3-P5", "1r-6è"
  -- Precios de referencia; cada grupo puede sobrescribirlos
  billing_mode billing_mode NOT NULL DEFAULT 'monthly',
  default_price_month numeric DEFAULT 0,
  default_price_quarter numeric DEFAULT 0,
  default_price_session numeric DEFAULT 0,
  default_price_one_off numeric DEFAULT 0,
  enrollment_fee numeric DEFAULT 0,          -- matrícula
  default_duration_minutes integer DEFAULT 60,
  default_sessions_per_week integer DEFAULT 1,
  min_participants integer DEFAULT 5,
  max_participants integer DEFAULT 20,
  requires_materials boolean DEFAULT false,
  materials_included boolean DEFAULT true,
  materials_notes text,
  requires_booking boolean DEFAULT false,
  requires_authorization boolean DEFAULT false,
  provider varchar,                          -- empresa externa que la imparte
  icon varchar,
  color varchar,
  cover_image_url text,
  sort_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  is_visible boolean DEFAULT true,           -- visible en el portal público
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (organization_id, code)
);

-- Instancia de una actividad en un centro durante un curso.
-- Es el "grupo" al que se apuntan los niños: tiene horario, aforo,
-- monitor y precio propios. Sustituye a `groups` de campmanager.
CREATE TABLE public.activity_groups (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  activity_id uuid NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.centers(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  name varchar NOT NULL,                     -- "Robótica P3-P5 (L-X)"
  description text,
  status group_status DEFAULT 'draft',
  -- Horario semanal: días ISO (1=lunes … 7=domingo) + franja
  weekdays smallint[] NOT NULL DEFAULT '{}',
  time_start time,
  time_end time,
  -- Horarios distintos por día (opcional): {"1":{"start":"17:00","end":"18:00"}, …}
  schedule_overrides jsonb DEFAULT '{}'::jsonb,
  room varchar,
  start_date date,
  end_date date,
  age_min integer,
  age_max integer,
  grades varchar,
  max_capacity integer,
  min_capacity integer,
  current_enrollment integer DEFAULT 0,
  waitlist_count integer DEFAULT 0,
  -- Precio efectivo del grupo (si null se hereda de activities)
  billing_mode billing_mode,
  price_month numeric,
  price_quarter numeric,
  price_session numeric,
  price_one_off numeric,
  enrollment_fee numeric,
  color varchar,
  notes text,
  internal_notes text,
  is_published boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX activity_groups_center_idx ON public.activity_groups (center_id, course_id);
CREATE INDEX activity_groups_activity_idx ON public.activity_groups (activity_id, course_id);

ALTER TABLE public.centers
  ADD CONSTRAINT centers_coordinator_fkey
  FOREIGN KEY (coordinator_staff_id) REFERENCES public.staff(id) DEFERRABLE INITIALLY DEFERRED;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. FAMILIAS Y NIÑOS
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE public.families (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  primary_contact_name varchar NOT NULL,
  primary_contact_relationship varchar,
  primary_contact_dni varchar,
  email varchar,
  email_secondary varchar,
  phone1 varchar,
  phone2 varchar,
  address text,
  city varchar,
  postal_code varchar,
  country varchar DEFAULT 'España',
  emergency_contact_name varchar,
  emergency_contact_phone varchar,
  emergency_contact_relationship varchar,
  -- Domiciliación bancaria: clave para la cuota mensual
  iban varchar,
  bank_holder_name varchar,
  bank_holder_dni varchar,
  sepa_mandate_reference varchar,
  sepa_mandate_signed_at date,
  preferred_payment_method payment_method DEFAULT 'direct_debit',
  user_id uuid REFERENCES public.profiles(id),
  portal_access_enabled boolean DEFAULT false,
  preferred_language varchar DEFAULT 'es',
  preferred_contact_method varchar,
  notes text,
  internal_notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.children (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- Centro escolar habitual del niño (donde cursa). Determina qué
  -- extraescolares tiene disponibles por defecto.
  center_id uuid REFERENCES public.centers(id),
  first_name varchar NOT NULL,
  last_name varchar NOT NULL,
  birth_date date NOT NULL,
  gender varchar,
  nationality varchar,
  dni varchar,
  health_card_number varchar,
  social_security_number varchar,
  school varchar,
  grade varchar,
  classroom varchar,
  photo_url text,
  tshirt_size varchar,
  shoe_size varchar,
  special_needs text,
  languages_spoken text[],
  notes text,
  internal_notes text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX children_center_idx ON public.children (center_id);

CREATE TABLE public.children_families (
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  is_primary boolean DEFAULT false,
  relationship varchar,
  custody_rights boolean DEFAULT true,
  can_pickup boolean DEFAULT true,
  can_authorize_medical boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (child_id, family_id)
);

CREATE TABLE public.siblings (
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  sibling_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  relationship_type varchar DEFAULT 'sibling',
  PRIMARY KEY (child_id, sibling_id)
);

CREATE TABLE public.child_medical_info (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id uuid NOT NULL UNIQUE REFERENCES public.children(id) ON DELETE CASCADE,
  allergies text[],
  allergies_details text,
  allergy_severity varchar,
  medications text[],
  medications_details text,
  medication_schedule jsonb DEFAULT '[]'::jsonb,
  medical_conditions text[],
  medical_conditions_details text,
  chronic_conditions text[],
  dietary_restrictions text[],
  dietary_preferences text,
  food_intolerances text[],
  vaccinations_complete boolean DEFAULT true,
  vaccination_details text,
  last_tetanus_date date,
  doctor_name varchar,
  doctor_phone varchar,
  doctor_email varchar,
  insurance_provider varchar,
  insurance_policy_number varchar,
  emergency_procedures text,
  epipen_required boolean DEFAULT false,
  inhaler_required boolean DEFAULT false,
  medical_notes text,
  last_medical_checkup date,
  medical_certificate_url text,
  medical_certificate_expires_at date,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.authorizations (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  type varchar NOT NULL,
  granted boolean DEFAULT false,
  granted_at timestamptz,
  granted_by varchar,
  granted_by_family_id uuid REFERENCES public.families(id),
  conditions text,
  valid_until date,
  document_url text,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.authorized_pickups (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  name varchar NOT NULL,
  dni varchar,
  relationship varchar,
  phone varchar,
  email varchar,
  photo_url text,
  authorized_days smallint[],
  authorized_activity_ids uuid[],
  requires_password boolean DEFAULT false,
  password_hash varchar,
  notes text,
  is_active boolean DEFAULT true,
  verified_at timestamptz,
  verified_by uuid REFERENCES public.profiles(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 6. PERSONAL
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE public.staff (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id),
  full_name varchar NOT NULL,
  first_name varchar,
  last_name varchar,
  dni varchar,
  birth_date date,
  email varchar,
  phone varchar,
  phone_secondary varchar,
  address text,
  city varchar,
  postal_code varchar,
  role user_role NOT NULL DEFAULT 'monitor',
  employment_type varchar,
  contract_type varchar,
  start_date date,
  end_date date,
  hourly_rate numeric,
  monthly_salary numeric,
  certifications text[],
  training_completed jsonb DEFAULT '[]'::jsonb,
  background_check_date date,
  background_check_status varchar,
  -- Certificado de delitos sexuales: obligatorio para trabajar con menores
  sex_offender_certificate_url text,
  sex_offender_certificate_date date,
  medical_certificate_url text,
  medical_certificate_expires_at date,
  availability jsonb DEFAULT '{}'::jsonb,
  max_hours_week integer,
  -- Actividades del catálogo que este monitor puede impartir
  skills text[],
  qualified_activity_ids uuid[],
  languages_spoken text[],
  photo_url text,
  notes text,
  internal_notes text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Asignación de monitor a un grupo de actividad (todo el curso, no por semana)
CREATE TABLE public.staff_assignments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  activity_group_id uuid NOT NULL REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  role varchar DEFAULT 'monitor',
  is_lead boolean DEFAULT false,
  start_date date,
  end_date date,
  weekdays smallint[],                       -- null = todos los días del grupo
  schedule_override jsonb,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (staff_id, activity_group_id)
);
CREATE INDEX staff_assignments_group_idx ON public.staff_assignments (activity_group_id);

CREATE TABLE public.staff_availability (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  date date NOT NULL,
  is_available boolean DEFAULT true,
  available_from time,
  available_until time,
  reason varchar,
  notes text,
  created_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 7. INSCRIPCIONES
-- ───────────────────────────────────────────────────────────────────────────

-- Una inscripción = un niño en un grupo de actividad durante un curso.
-- Un niño puede tener varias (Robótica + Fútbol + acogida matinal).
CREATE TABLE public.enrollments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  activity_group_id uuid NOT NULL REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.centers(id),
  course_id uuid NOT NULL REFERENCES public.courses(id),
  status enrollment_status DEFAULT 'pending',
  -- Alta y baja: permiten prorratear la cuota del primer y último mes
  start_date date NOT NULL,
  end_date date,                             -- null = hasta fin de curso
  -- Días concretos si el niño no asiste todos los del grupo
  weekdays smallint[],                       -- null = todos los del grupo
  enrolled_at timestamptz DEFAULT now(),
  approved_at timestamptz,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  completed_at timestamptz,
  cancellation_reason text,
  cancelled_by uuid REFERENCES public.profiles(id),
  waitlist_position integer,
  -- Precio congelado en el momento del alta
  billing_mode billing_mode NOT NULL DEFAULT 'monthly',
  unit_price numeric DEFAULT 0,              -- cuota mensual / trimestral / única
  enrollment_fee numeric DEFAULT 0,
  discount_percent numeric DEFAULT 0,
  discount_amount numeric DEFAULT 0,
  discount_codes text[],
  sibling_discount boolean DEFAULT false,
  scholarship_percent numeric DEFAULT 0,
  scholarship_notes text,
  total_billed numeric DEFAULT 0,
  amount_paid numeric DEFAULT 0,
  amount_pending numeric DEFAULT 0,
  special_requests text,
  notes text,
  internal_notes text,
  enrollment_source varchar,                 -- portal | admin | import | ampa
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (child_id, activity_group_id, course_id)
);
CREATE INDEX enrollments_group_idx ON public.enrollments (activity_group_id, status);
CREATE INDEX enrollments_child_idx ON public.enrollments (child_id, course_id);
CREATE INDEX enrollments_center_idx ON public.enrollments (center_id, course_id);

-- Solicitud de inscripción desde el portal público (pre-alta)
CREATE TABLE public.enrollment_requests (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  parent_first_name varchar NOT NULL,
  parent_last_name varchar NOT NULL,
  parent_email varchar NOT NULL,
  parent_phone varchar NOT NULL,
  parent_phone_secondary varchar,
  parent_dni varchar,
  parent_relationship varchar,
  address text,
  city varchar,
  postal_code varchar,
  iban varchar,
  child_first_name varchar NOT NULL,
  child_last_name varchar NOT NULL,
  child_birth_date date NOT NULL,
  child_gender varchar,
  child_school varchar,
  child_grade varchar,
  child_photo_url text,
  allergies text[],
  allergies_details text,
  medications text[],
  medications_details text,
  medical_conditions text[],
  medical_conditions_details text,
  dietary_restrictions text[],
  vaccinations_complete boolean DEFAULT true,
  health_notes text,
  emergency_contacts jsonb DEFAULT '[]'::jsonb,
  authorized_pickups jsonb DEFAULT '[]'::jsonb,
  center_id uuid REFERENCES public.centers(id),
  course_id uuid REFERENCES public.courses(id),
  requested_group_ids uuid[],                -- grupos de actividad solicitados
  authorization_photos boolean DEFAULT false,
  authorization_outings boolean DEFAULT false,
  authorization_medical boolean DEFAULT false,
  authorization_rrss boolean DEFAULT false,
  authorization_leave_alone boolean DEFAULT false,
  parent_notes text,
  special_needs text,
  how_did_you_hear varchar,
  status enrollment_request_status DEFAULT 'draft',
  submission_step integer DEFAULT 1,
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  review_notes text,
  calculated_price numeric,
  child_id uuid REFERENCES public.children(id),
  family_id uuid REFERENCES public.families(id),
  submission_ip inet,
  user_agent text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 8. ASISTENCIA
-- ───────────────────────────────────────────────────────────────────────────

-- Una fila por niño / día / sesión de actividad.
CREATE TABLE public.daily_attendance (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  enrollment_id uuid NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  activity_group_id uuid NOT NULL REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  date date NOT NULL,
  status attendance_status DEFAULT 'pending',
  check_in_at timestamptz,
  check_in_method varchar,
  checked_in_by uuid REFERENCES public.staff(id),
  check_out_at timestamptz,
  check_out_method varchar,
  checked_out_by uuid REFERENCES public.staff(id),
  picked_up_by_name varchar,
  picked_up_by_relationship varchar,
  picked_up_by_dni varchar,
  pickup_authorized boolean DEFAULT true,
  is_billable boolean DEFAULT true,          -- falsa si la sesión se anuló
  notes text,
  internal_notes text,
  local_id varchar,
  synced_at timestamptz,
  device_id varchar,
  sync_version integer DEFAULT 1,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (enrollment_id, date)
);
CREATE INDEX daily_attendance_group_date_idx ON public.daily_attendance (activity_group_id, date);
CREATE INDEX daily_attendance_date_idx ON public.daily_attendance (date);

CREATE TABLE public.absence_notifications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text,
  is_medical boolean DEFAULT false,
  requires_justification boolean DEFAULT false,
  justification_document_url text,
  notified_by_family_id uuid REFERENCES public.families(id),
  communication_id uuid,
  requires_approval boolean DEFAULT false,
  approved_by uuid REFERENCES public.profiles(id),
  approved_at timestamptz,
  approval_notes text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.pickup_requests (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  activity_group_id uuid REFERENCES public.activity_groups(id),
  date date NOT NULL,
  requested_pickup_time time,
  pickup_person_name varchar,
  pickup_person_relationship varchar,
  pickup_person_phone varchar,
  pickup_person_dni varchar,
  reason text,
  status pickup_request_status DEFAULT 'pending',
  approved_by uuid REFERENCES public.profiles(id),
  approved_at timestamptz,
  actual_pickup_time timestamptz,
  picked_up_by_staff uuid REFERENCES public.staff(id),
  requested_by_family_id uuid REFERENCES public.families(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 9. FACTURACIÓN
-- ───────────────────────────────────────────────────────────────────────────

-- Cargo de una inscripción en un periodo. Es la unidad que se factura.
-- Se genera mes a mes desde billing_periods × enrollments activas.
CREATE TABLE public.enrollment_charges (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  billing_period_id uuid NOT NULL REFERENCES public.billing_periods(id) ON DELETE CASCADE,
  invoice_id uuid,
  concept varchar NOT NULL,                  -- "Robótica — Noviembre 2026"
  charge_type varchar DEFAULT 'fee',         -- fee | enrollment_fee | material | penalty | adjustment
  base_amount numeric NOT NULL DEFAULT 0,
  -- Prorrateo por alta/baja a mitad de mes
  prorate_factor numeric DEFAULT 1,
  sessions_expected integer,
  sessions_attended integer,
  discount_amount numeric DEFAULT 0,
  discount_reason text,
  scholarship_amount numeric DEFAULT 0,
  amount numeric NOT NULL DEFAULT 0,         -- importe final del cargo
  status payment_status DEFAULT 'pending',
  is_locked boolean DEFAULT false,           -- true una vez facturado
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (enrollment_id, billing_period_id, charge_type)
);
CREATE INDEX enrollment_charges_period_idx ON public.enrollment_charges (billing_period_id, status);

CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  family_id uuid REFERENCES public.families(id),
  billing_period_id uuid REFERENCES public.billing_periods(id),
  invoice_number varchar NOT NULL UNIQUE,
  issue_date date NOT NULL,
  due_date date,
  paid_date date,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric NOT NULL DEFAULT 0,
  tax_rate numeric DEFAULT 0,
  tax_amount numeric DEFAULT 0,
  discount_amount numeric DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  amount_paid numeric DEFAULT 0,
  status payment_status DEFAULT 'pending',
  payment_method payment_method,
  -- Remesa SEPA
  sepa_batch_id uuid,
  sepa_status varchar,
  pdf_url text,
  sent_at timestamptz,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX invoices_family_idx ON public.invoices (family_id, status);

ALTER TABLE public.enrollment_charges
  ADD CONSTRAINT enrollment_charges_invoice_fkey
  FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

-- Remesa de domiciliaciones de un periodo
CREATE TABLE public.sepa_batches (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  billing_period_id uuid REFERENCES public.billing_periods(id),
  reference varchar NOT NULL,
  collection_date date NOT NULL,
  invoice_count integer DEFAULT 0,
  total_amount numeric DEFAULT 0,
  status varchar DEFAULT 'draft',            -- draft | generated | submitted | settled | partial
  xml_url text,
  generated_at timestamptz,
  submitted_at timestamptz,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  family_id uuid REFERENCES public.families(id),
  enrollment_id uuid REFERENCES public.enrollments(id),
  amount numeric NOT NULL,
  currency varchar DEFAULT 'EUR',
  method payment_method NOT NULL,
  reference varchar,
  transaction_id varchar,
  status payment_status DEFAULT 'pending',
  paid_at timestamptz,
  receipt_url text,
  receipt_number varchar,
  -- Devolución de recibo domiciliado
  returned_at timestamptz,
  return_reason varchar,
  return_fee numeric DEFAULT 0,
  refunded_at timestamptz,
  refund_amount numeric,
  refund_reason text,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.discount_codes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code varchar NOT NULL UNIQUE,
  description text,
  discount_type varchar NOT NULL,            -- percent | fixed
  discount_value numeric NOT NULL,
  applicable_to varchar,                     -- all | activity | center | course
  applicable_activity_ids uuid[],
  applicable_center_ids uuid[],
  max_uses integer,
  current_uses integer DEFAULT 0,
  max_uses_per_family integer DEFAULT 1,
  valid_from date,
  valid_until date,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.discount_code_usages (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  discount_code_id uuid NOT NULL REFERENCES public.discount_codes(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  family_id uuid REFERENCES public.families(id),
  discount_applied numeric NOT NULL,
  used_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 10. INCIDENCIAS, ALERTAS, COMUNICACIONES, DOCUMENTOS
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE public.incidents (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id uuid REFERENCES public.children(id),
  staff_id uuid REFERENCES public.staff(id),
  center_id uuid REFERENCES public.centers(id),
  activity_group_id uuid REFERENCES public.activity_groups(id),
  date date NOT NULL,
  time time,
  type incident_type NOT NULL,
  severity incident_severity DEFAULT 'low',
  status incident_status DEFAULT 'reported',
  title varchar NOT NULL,
  description text NOT NULL,
  location varchar,
  witnesses text[],
  other_children_involved uuid[],
  immediate_actions_taken text,
  resolution text,
  follow_up_required boolean DEFAULT false,
  follow_up_notes text,
  reported_by uuid REFERENCES public.staff(id),
  resolved_by uuid REFERENCES public.staff(id),
  resolved_at timestamptz,
  parent_notified boolean DEFAULT false,
  parent_notified_at timestamptz,
  parent_notified_method varchar,
  parent_response text,
  attachments text[],
  medical_attention_required boolean DEFAULT false,
  medical_attention_given text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.alerts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  type alert_type NOT NULL,
  priority alert_priority DEFAULT 'medium',
  status alert_status DEFAULT 'active',
  child_id uuid REFERENCES public.children(id),
  enrollment_id uuid REFERENCES public.enrollments(id),
  center_id uuid REFERENCES public.centers(id),
  activity_group_id uuid REFERENCES public.activity_groups(id),
  staff_id uuid REFERENCES public.staff(id),
  incident_id uuid REFERENCES public.incidents(id),
  date date,
  time time,
  title varchar NOT NULL,
  message text NOT NULL,
  recommended_action text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id),
  acknowledged_by uuid REFERENCES public.profiles(id),
  acknowledged_at timestamptz,
  assigned_to uuid REFERENCES public.profiles(id),
  resolved_by uuid REFERENCES public.profiles(id),
  resolved_at timestamptz,
  resolution_notes text,
  dismissed_by uuid REFERENCES public.profiles(id),
  dismissed_at timestamptz,
  dismissal_reason text,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.communications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  type communication_type NOT NULL,
  direction communication_direction NOT NULL,
  status communication_status DEFAULT 'sent',
  from_user_id uuid REFERENCES public.profiles(id),
  from_family_id uuid REFERENCES public.families(id),
  from_name varchar,
  from_email varchar,
  from_phone varchar,
  to_user_id uuid REFERENCES public.profiles(id),
  to_family_id uuid REFERENCES public.families(id),
  to_role user_role,
  to_center_id uuid REFERENCES public.centers(id),
  to_activity_group_id uuid REFERENCES public.activity_groups(id),
  to_activity_id uuid REFERENCES public.activities(id),
  child_id uuid REFERENCES public.children(id),
  enrollment_id uuid REFERENCES public.enrollments(id),
  incident_id uuid REFERENCES public.incidents(id),
  date date,
  subject varchar,
  message text NOT NULL,
  response text,
  responded_by uuid REFERENCES public.profiles(id),
  responded_at timestamptz,
  channel communication_channel,
  scheduled_for timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.absence_notifications
  ADD CONSTRAINT absence_notifications_communication_fkey
  FOREIGN KEY (communication_id) REFERENCES public.communications(id) ON DELETE SET NULL;

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id),
  family_id uuid REFERENCES public.families(id),
  type notification_type,
  channel communication_channel NOT NULL,
  title varchar NOT NULL,
  body text NOT NULL,
  action_url text,
  action_label varchar,
  related_child_id uuid REFERENCES public.children(id),
  related_alert_id uuid REFERENCES public.alerts(id),
  related_incident_id uuid REFERENCES public.incidents(id),
  related_communication_id uuid REFERENCES public.communications(id),
  status varchar DEFAULT 'pending',
  scheduled_for timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.document_templates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name varchar NOT NULL,
  description text,
  document_type document_type NOT NULL,
  is_required boolean DEFAULT false,
  applies_to_activity_ids uuid[],            -- null/vacío = todas
  template_url text,
  instructions text,
  is_active boolean DEFAULT true,
  sort_order integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.documents (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  template_id uuid REFERENCES public.document_templates(id),
  family_id uuid REFERENCES public.families(id),
  child_id uuid REFERENCES public.children(id),
  enrollment_id uuid REFERENCES public.enrollments(id),
  enrollment_request_id uuid REFERENCES public.enrollment_requests(id),
  document_type document_type NOT NULL,
  document_name varchar NOT NULL,
  file_url text NOT NULL,
  file_size_kb integer,
  mime_type varchar,
  status document_status DEFAULT 'uploaded',
  uploaded_by uuid REFERENCES public.profiles(id),
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  review_notes text,
  expires_at date,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 11. EVENTOS, MATERIAL Y TRANSPORTE
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  center_id uuid REFERENCES public.centers(id),
  activity_group_id uuid REFERENCES public.activity_groups(id),
  course_id uuid REFERENCES public.courses(id),
  type event_type NOT NULL,
  title varchar NOT NULL,
  description text,
  date date NOT NULL,
  start_time time,
  end_time time,
  all_day boolean DEFAULT false,
  location varchar,
  location_address text,
  location_coordinates geography(Point,4326),
  max_participants integer,
  current_participants integer DEFAULT 0,
  requires_authorization boolean DEFAULT false,
  requires_payment boolean DEFAULT false,
  price numeric,
  requires_transport boolean DEFAULT false,
  materials_needed text[],
  what_to_bring text,
  staff_assigned uuid[],
  is_published boolean DEFAULT false,
  is_cancelled boolean DEFAULT false,
  cancellation_reason text,
  cover_image_url text,
  gallery_urls text[],
  notes text,
  parent_info text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.inventory_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  center_id uuid REFERENCES public.centers(id),
  activity_id uuid REFERENCES public.activities(id),
  type material_type NOT NULL,
  name varchar NOT NULL,
  description text,
  sku varchar,
  barcode varchar,
  quantity_total integer DEFAULT 0,
  quantity_available integer DEFAULT 0,
  quantity_in_use integer DEFAULT 0,
  quantity_damaged integer DEFAULT 0,
  quantity_lost integer DEFAULT 0,
  minimum_stock integer DEFAULT 0,
  reorder_point integer,
  location varchar,
  storage_location varchar,
  purchase_date date,
  purchase_price numeric,
  supplier varchar,
  status material_status DEFAULT 'available',
  condition_notes text,
  requires_maintenance boolean DEFAULT false,
  last_maintenance_date date,
  next_maintenance_date date,
  photo_url text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  type varchar NOT NULL,
  quantity integer NOT NULL,
  moved_by uuid REFERENCES public.staff(id),
  moved_to_center uuid REFERENCES public.centers(id),
  moved_to_group uuid REFERENCES public.activity_groups(id),
  moved_to_event uuid REFERENCES public.events(id),
  from_location varchar,
  to_location varchar,
  reason text,
  notes text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.transport_routes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  center_id uuid REFERENCES public.centers(id),
  name varchar NOT NULL,
  description text,
  type transport_type NOT NULL,
  vehicle_name varchar,
  vehicle_plate varchar,
  vehicle_capacity integer,
  driver_id uuid REFERENCES public.staff(id),
  stops jsonb DEFAULT '[]'::jsonb,
  departure_time time,
  estimated_duration_minutes integer,
  operating_days smallint[],
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.transport_trips (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  route_id uuid NOT NULL REFERENCES public.transport_routes(id) ON DELETE CASCADE,
  date date NOT NULL,
  scheduled_departure time NOT NULL,
  status transport_status DEFAULT 'scheduled',
  actual_departure_time timestamptz,
  current_location geography(Point,4326),
  estimated_arrival_time timestamptz,
  actual_arrival_time timestamptz,
  driver_id uuid REFERENCES public.staff(id),
  assistant_id uuid REFERENCES public.staff(id),
  passenger_count integer DEFAULT 0,
  has_incidents boolean DEFAULT false,
  incident_notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.transport_passengers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id uuid NOT NULL REFERENCES public.transport_trips(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  pickup_stop_index integer,
  dropoff_stop_index integer,
  picked_up boolean DEFAULT false,
  picked_up_at timestamptz,
  dropped_off boolean DEFAULT false,
  dropped_off_at timestamptz,
  notes text,
  created_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 12. AUDITORÍA Y MÉTRICAS
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid REFERENCES public.organizations(id),
  user_id uuid REFERENCES public.profiles(id),
  user_email varchar,
  user_role user_role,
  action varchar NOT NULL,
  table_name varchar NOT NULL,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  changes jsonb,
  ip_address inet,
  user_agent text,
  device_type varchar,
  location varchar,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.daily_snapshots (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  center_id uuid REFERENCES public.centers(id),
  date date NOT NULL,
  total_enrolled integer DEFAULT 0,
  total_present integer DEFAULT 0,
  total_absent integer DEFAULT 0,
  total_late integer DEFAULT 0,
  attendance_rate numeric,
  total_groups_running integer DEFAULT 0,
  total_staff integer DEFAULT 0,
  staff_present integer DEFAULT 0,
  staff_absent integer DEFAULT 0,
  total_incidents integer DEFAULT 0,
  high_severity_incidents integer DEFAULT 0,
  total_alerts integer DEFAULT 0,
  critical_alerts integer DEFAULT 0,
  payments_received numeric DEFAULT 0,
  payments_pending numeric DEFAULT 0,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 13. FUNCIONES AUXILIARES (SECURITY DEFINER — usadas por las políticas RLS)
--     Igual que en campmanager: evitan la evaluación anidada de RLS que
--     falla en silencio cuando una subconsulta toca otra tabla protegida.
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_user_organization_id()
RETURNS uuid LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.user_role()
RETURNS user_role LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT role IN ('super_admin','admin','coordinator','monitor','kitchen_staff','driver')
     FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT role IN ('super_admin','admin','coordinator')
     FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_parent()
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT COALESCE((SELECT role = 'parent' FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_parent_of_child(p_child_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.children_families cf
    JOIN public.families f ON f.id = cf.family_id
    WHERE cf.child_id = p_child_id AND f.user_id = auth.uid()
  );
$$;

-- Notificación de ausencia por parte de la familia (bypass de RLS anidada)
CREATE OR REPLACE FUNCTION public.notify_absence(
  p_child_id uuid,
  p_enrollment_id uuid,
  p_start_date date,
  p_end_date date,
  p_reason text DEFAULT NULL,
  p_is_medical boolean DEFAULT false
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_family_id uuid;
  v_id uuid;
BEGIN
  IF NOT public.is_parent_of_child(p_child_id) THEN
    RAISE EXCEPTION 'No autorizado para este alumno';
  END IF;

  SELECT f.id INTO v_family_id
  FROM public.families f
  JOIN public.children_families cf ON cf.family_id = f.id
  WHERE cf.child_id = p_child_id AND f.user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.absence_notifications
    (child_id, enrollment_id, start_date, end_date, reason, is_medical, notified_by_family_id)
  VALUES
    (p_child_id, p_enrollment_id, p_start_date, p_end_date, p_reason, p_is_medical, v_family_id)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 14. ALTA/BAJA MASIVA DE ACTIVIDADES EN CENTROS
--     Requisito específico de Llumya: poder añadir o quitar una actividad
--     de todos los centros (o de un subconjunto) en una sola operación.
-- ───────────────────────────────────────────────────────────────────────────

-- Despliega una actividad del catálogo en varios centros a la vez.
-- p_center_ids = NULL → todos los centros activos de la organización.
-- Es idempotente: si el grupo ya existe para ese centro/curso/actividad
-- con el mismo nombre, no lo duplica.
CREATE OR REPLACE FUNCTION public.deploy_activity_to_centers(
  p_activity_id uuid,
  p_course_id uuid,
  p_center_ids uuid[] DEFAULT NULL,
  p_weekdays smallint[] DEFAULT NULL,
  p_time_start time DEFAULT NULL,
  p_time_end time DEFAULT NULL,
  p_max_capacity integer DEFAULT NULL,
  p_price_month numeric DEFAULT NULL,
  p_name_suffix varchar DEFAULT NULL
) RETURNS TABLE (center_id uuid, activity_group_id uuid, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org_id uuid;
  v_activity public.activities%ROWTYPE;
  v_center record;
  v_group_id uuid;
  v_name varchar;
  v_created boolean;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo administradores pueden desplegar actividades';
  END IF;

  SELECT * INTO v_activity FROM public.activities WHERE id = p_activity_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Actividad no encontrada';
  END IF;
  v_org_id := v_activity.organization_id;

  IF v_org_id <> public.get_user_organization_id() THEN
    RAISE EXCEPTION 'Actividad de otra organización';
  END IF;

  v_name := COALESCE(NULLIF(p_name_suffix, ''), v_activity.name);

  FOR v_center IN
    SELECT c.id
    FROM public.centers c
    WHERE c.organization_id = v_org_id
      AND c.is_active
      AND (p_center_ids IS NULL OR c.id = ANY(p_center_ids))
  LOOP
    SELECT ag.id INTO v_group_id
    FROM public.activity_groups ag
    WHERE ag.activity_id = p_activity_id
      AND ag.center_id = v_center.id
      AND ag.course_id = p_course_id
      AND ag.name = v_name
    LIMIT 1;

    IF v_group_id IS NULL THEN
      INSERT INTO public.activity_groups (
        organization_id, activity_id, center_id, course_id, name,
        weekdays, time_start, time_end, max_capacity,
        billing_mode, price_month, price_quarter, price_session, price_one_off,
        enrollment_fee, age_min, age_max, grades, color, status
      ) VALUES (
        v_org_id, p_activity_id, v_center.id, p_course_id, v_name,
        COALESCE(p_weekdays, '{}'::smallint[]), p_time_start, p_time_end,
        COALESCE(p_max_capacity, v_activity.max_participants),
        v_activity.billing_mode,
        COALESCE(p_price_month, v_activity.default_price_month),
        v_activity.default_price_quarter,
        v_activity.default_price_session,
        v_activity.default_price_one_off,
        v_activity.enrollment_fee,
        v_activity.age_min, v_activity.age_max, v_activity.grades,
        v_activity.color, 'open'
      ) RETURNING id INTO v_group_id;
      v_created := true;
    ELSE
      v_created := false;
    END IF;

    center_id := v_center.id;
    activity_group_id := v_group_id;
    created := v_created;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- Retira una actividad de varios centros. Por seguridad no borra grupos
-- con inscripciones activas: los marca como 'cancelled' y devuelve el
-- recuento, para que la interfaz pueda avisar.
CREATE OR REPLACE FUNCTION public.withdraw_activity_from_centers(
  p_activity_id uuid,
  p_course_id uuid,
  p_center_ids uuid[] DEFAULT NULL,
  p_force boolean DEFAULT false
) RETURNS TABLE (activity_group_id uuid, center_id uuid, action text, active_enrollments integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org_id uuid;
  v_group record;
  v_count integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo administradores pueden retirar actividades';
  END IF;

  SELECT organization_id INTO v_org_id FROM public.activities WHERE id = p_activity_id;
  IF v_org_id IS NULL OR v_org_id <> public.get_user_organization_id() THEN
    RAISE EXCEPTION 'Actividad no encontrada en tu organización';
  END IF;

  FOR v_group IN
    SELECT ag.id, ag.center_id
    FROM public.activity_groups ag
    WHERE ag.activity_id = p_activity_id
      AND ag.course_id = p_course_id
      AND (p_center_ids IS NULL OR ag.center_id = ANY(p_center_ids))
  LOOP
    SELECT count(*) INTO v_count
    FROM public.enrollments e
    WHERE e.activity_group_id = v_group.id
      AND e.status IN ('pending','approved','confirmed','active','waitlist');

    IF v_count = 0 THEN
      DELETE FROM public.activity_groups WHERE id = v_group.id;
      action := 'deleted';
    ELSIF p_force THEN
      UPDATE public.activity_groups SET status = 'cancelled', updated_at = now()
      WHERE id = v_group.id;
      action := 'cancelled';
    ELSE
      action := 'skipped';
    END IF;

    activity_group_id := v_group.id;
    center_id := v_group.center_id;
    active_enrollments := v_count;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 15. GENERACIÓN DE CUOTAS MENSUALES
-- ───────────────────────────────────────────────────────────────────────────

-- Cuenta las sesiones reales de un grupo entre dos fechas, descontando
-- los días marcados como cerrados en special_days.
CREATE OR REPLACE FUNCTION public.count_group_sessions(
  p_activity_group_id uuid,
  p_from date,
  p_to date
) RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(count(*)::int, 0)
  FROM public.activity_groups ag
  CROSS JOIN LATERAL generate_series(p_from, p_to, interval '1 day') AS d(day)
  WHERE ag.id = p_activity_group_id
    AND EXTRACT(ISODOW FROM d.day)::smallint = ANY(ag.weekdays)
    AND NOT EXISTS (
      SELECT 1 FROM public.special_days sd
      WHERE sd.date = d.day::date
        AND sd.is_closed
        AND sd.organization_id = ag.organization_id
        AND (sd.center_id IS NULL OR sd.center_id = ag.center_id)
    );
$$;

-- Genera (o regenera) los cargos de un periodo de facturación para todas
-- las inscripciones activas. Prorratea el primer y el último mes según las
-- sesiones realmente cubiertas. No toca cargos ya bloqueados (facturados).
CREATE OR REPLACE FUNCTION public.generate_period_charges(
  p_billing_period_id uuid
) RETURNS TABLE (charges_created integer, charges_updated integer, total_amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_period public.billing_periods%ROWTYPE;
  v_org_id uuid;
  v_enr record;
  v_from date;
  v_to date;
  v_sessions_total integer;
  v_sessions_covered integer;
  v_factor numeric;
  v_base numeric;
  v_discount numeric;
  v_scholarship numeric;
  v_amount numeric;
  v_existing uuid;
  v_locked boolean;
  v_created integer := 0;
  v_updated integer := 0;
  v_total numeric := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo administradores pueden generar cuotas';
  END IF;

  SELECT * INTO v_period FROM public.billing_periods WHERE id = p_billing_period_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Periodo de facturación no encontrado';
  END IF;

  SELECT organization_id INTO v_org_id FROM public.courses WHERE id = v_period.course_id;
  IF v_org_id <> public.get_user_organization_id() THEN
    RAISE EXCEPTION 'Periodo de otra organización';
  END IF;

  FOR v_enr IN
    SELECT e.id, e.activity_group_id, e.unit_price, e.billing_mode,
           e.start_date, e.end_date, e.discount_percent, e.discount_amount,
           e.scholarship_percent,
           a.name AS activity_name
    FROM public.enrollments e
    JOIN public.activity_groups ag ON ag.id = e.activity_group_id
    JOIN public.activities a ON a.id = ag.activity_id
    WHERE e.course_id = v_period.course_id
      AND e.status IN ('confirmed','active')
      AND e.billing_mode IN ('monthly','quarterly')
      AND e.start_date <= v_period.end_date
      AND (e.end_date IS NULL OR e.end_date >= v_period.start_date)
  LOOP
    -- Tramo del periodo realmente cubierto por la inscripción
    v_from := GREATEST(v_enr.start_date, v_period.start_date);
    v_to   := LEAST(COALESCE(v_enr.end_date, v_period.end_date), v_period.end_date);

    v_sessions_total   := public.count_group_sessions(v_enr.activity_group_id, v_period.start_date, v_period.end_date);
    v_sessions_covered := public.count_group_sessions(v_enr.activity_group_id, v_from, v_to);

    IF v_sessions_covered = 0 THEN
      CONTINUE;
    END IF;

    v_factor := CASE WHEN v_sessions_total > 0
                     THEN ROUND(v_sessions_covered::numeric / v_sessions_total, 4)
                     ELSE 1 END;

    v_base        := ROUND(COALESCE(v_enr.unit_price, 0) * v_factor, 2);
    v_discount    := ROUND(v_base * COALESCE(v_enr.discount_percent, 0) / 100, 2)
                     + COALESCE(v_enr.discount_amount, 0);
    v_scholarship := ROUND(v_base * COALESCE(v_enr.scholarship_percent, 0) / 100, 2);
    v_amount      := GREATEST(v_base - v_discount - v_scholarship, 0);

    SELECT id, is_locked INTO v_existing, v_locked
    FROM public.enrollment_charges
    WHERE enrollment_id = v_enr.id
      AND billing_period_id = p_billing_period_id
      AND charge_type = 'fee';

    IF v_existing IS NULL THEN
      INSERT INTO public.enrollment_charges (
        organization_id, enrollment_id, billing_period_id, concept, charge_type,
        base_amount, prorate_factor, sessions_expected, discount_amount,
        scholarship_amount, amount
      ) VALUES (
        v_org_id, v_enr.id, p_billing_period_id,
        v_enr.activity_name || ' — ' || v_period.name, 'fee',
        COALESCE(v_enr.unit_price, 0), v_factor, v_sessions_covered, v_discount,
        v_scholarship, v_amount
      );
      v_created := v_created + 1;
      v_total := v_total + v_amount;
    ELSIF NOT v_locked THEN
      UPDATE public.enrollment_charges SET
        base_amount = COALESCE(v_enr.unit_price, 0),
        prorate_factor = v_factor,
        sessions_expected = v_sessions_covered,
        discount_amount = v_discount,
        scholarship_amount = v_scholarship,
        amount = v_amount,
        concept = v_enr.activity_name || ' — ' || v_period.name,
        updated_at = now()
      WHERE id = v_existing;
      v_updated := v_updated + 1;
      v_total := v_total + v_amount;
    END IF;
  END LOOP;

  charges_created := v_created;
  charges_updated := v_updated;
  total_amount := v_total;
  RETURN NEXT;
END;
$$;

-- Agrupa los cargos pendientes de un periodo en una factura por familia.
CREATE OR REPLACE FUNCTION public.generate_period_invoices(
  p_billing_period_id uuid
) RETURNS TABLE (invoices_created integer, total_amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_period public.billing_periods%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_fam record;
  v_invoice_id uuid;
  v_number varchar;
  v_lines jsonb;
  v_subtotal numeric;
  v_count integer := 0;
  v_total numeric := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo administradores pueden facturar';
  END IF;

  SELECT * INTO v_period FROM public.billing_periods WHERE id = p_billing_period_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Periodo no encontrado'; END IF;

  SELECT o.* INTO v_org
  FROM public.organizations o
  JOIN public.courses c ON c.organization_id = o.id
  WHERE c.id = v_period.course_id;

  IF v_org.id <> public.get_user_organization_id() THEN
    RAISE EXCEPTION 'Periodo de otra organización';
  END IF;

  FOR v_fam IN
    SELECT f.id AS family_id
    FROM public.enrollment_charges ec
    JOIN public.enrollments e ON e.id = ec.enrollment_id
    JOIN public.children_families cf ON cf.child_id = e.child_id AND cf.is_primary
    JOIN public.families f ON f.id = cf.family_id
    WHERE ec.billing_period_id = p_billing_period_id
      AND ec.invoice_id IS NULL
      AND ec.status = 'pending'
    GROUP BY f.id
  LOOP
    SELECT jsonb_agg(jsonb_build_object(
             'charge_id', ec.id,
             'concept', ec.concept,
             'child', ch.first_name || ' ' || ch.last_name,
             'quantity', 1,
             'unit_price', ec.base_amount,
             'discount', ec.discount_amount + ec.scholarship_amount,
             'amount', ec.amount
           )),
           COALESCE(sum(ec.amount), 0)
      INTO v_lines, v_subtotal
    FROM public.enrollment_charges ec
    JOIN public.enrollments e ON e.id = ec.enrollment_id
    JOIN public.children ch ON ch.id = e.child_id
    JOIN public.children_families cf ON cf.child_id = e.child_id AND cf.is_primary
    WHERE ec.billing_period_id = p_billing_period_id
      AND ec.invoice_id IS NULL
      AND ec.status = 'pending'
      AND cf.family_id = v_fam.family_id;

    IF v_subtotal IS NULL OR v_subtotal <= 0 THEN CONTINUE; END IF;

    v_number := COALESCE(v_org.invoice_prefix, 'LLU') || '-' ||
                to_char(COALESCE(v_period.billing_date, v_period.end_date), 'YYYYMM') || '-' ||
                lpad(v_org.next_invoice_number::text, 5, '0');

    INSERT INTO public.invoices (
      organization_id, family_id, billing_period_id, invoice_number,
      issue_date, due_date, line_items, subtotal, tax_rate, tax_amount, total
    ) VALUES (
      v_org.id, v_fam.family_id, p_billing_period_id, v_number,
      COALESCE(v_period.billing_date, CURRENT_DATE),
      COALESCE(v_period.due_date, CURRENT_DATE + 15),
      v_lines, v_subtotal, COALESCE(v_org.tax_rate, 0),
      ROUND(v_subtotal * COALESCE(v_org.tax_rate, 0) / 100, 2),
      ROUND(v_subtotal * (1 + COALESCE(v_org.tax_rate, 0) / 100), 2)
    ) RETURNING id INTO v_invoice_id;

    UPDATE public.organizations
      SET next_invoice_number = next_invoice_number + 1
    WHERE id = v_org.id;

    UPDATE public.enrollment_charges ec
      SET invoice_id = v_invoice_id, is_locked = true, updated_at = now()
    FROM public.enrollments e
    JOIN public.children_families cf ON cf.child_id = e.child_id AND cf.is_primary
    WHERE ec.enrollment_id = e.id
      AND ec.billing_period_id = p_billing_period_id
      AND ec.invoice_id IS NULL
      AND ec.status = 'pending'
      AND cf.family_id = v_fam.family_id;

    v_count := v_count + 1;
    v_total := v_total + v_subtotal;
  END LOOP;

  invoices_created := v_count;
  total_amount := v_total;
  RETURN NEXT;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 16. TRIGGERS
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attname = 'updated_at'
  LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()',
      t || '_touch_updated_at', t);
  END LOOP;
END $$;

-- Mantiene activity_groups.current_enrollment sincronizado
CREATE OR REPLACE FUNCTION public.sync_group_enrollment_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_group uuid;
BEGIN
  v_group := COALESCE(NEW.activity_group_id, OLD.activity_group_id);
  UPDATE public.activity_groups ag SET
    current_enrollment = (
      SELECT count(*) FROM public.enrollments e
      WHERE e.activity_group_id = v_group
        AND e.status IN ('approved','confirmed','active')),
    waitlist_count = (
      SELECT count(*) FROM public.enrollments e
      WHERE e.activity_group_id = v_group AND e.status = 'waitlist')
  WHERE ag.id = v_group;
  RETURN NULL;
END;
$$;

CREATE TRIGGER enrollments_sync_count
AFTER INSERT OR UPDATE OF status, activity_group_id OR DELETE ON public.enrollments
FOR EACH ROW EXECUTE FUNCTION public.sync_group_enrollment_count();

-- Recalcula lo pagado/pendiente de la inscripción a partir de sus cargos
CREATE OR REPLACE FUNCTION public.sync_enrollment_balance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_enr uuid;
BEGIN
  v_enr := COALESCE(NEW.enrollment_id, OLD.enrollment_id);
  UPDATE public.enrollments e SET
    total_billed   = (SELECT COALESCE(sum(amount), 0) FROM public.enrollment_charges WHERE enrollment_id = v_enr),
    amount_paid    = (SELECT COALESCE(sum(amount), 0) FROM public.enrollment_charges WHERE enrollment_id = v_enr AND status = 'paid'),
    amount_pending = (SELECT COALESCE(sum(amount), 0) FROM public.enrollment_charges WHERE enrollment_id = v_enr AND status <> 'paid')
  WHERE e.id = v_enr;
  RETURN NULL;
END;
$$;

CREATE TRIGGER enrollment_charges_sync_balance
AFTER INSERT OR UPDATE OR DELETE ON public.enrollment_charges
FOR EACH ROW EXECUTE FUNCTION public.sync_enrollment_balance();

-- Crea el perfil al registrarse un usuario
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, organization_id)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    COALESCE((NEW.raw_user_meta_data->>'role')::user_role, 'viewer'),
    (NEW.raw_user_meta_data->>'organization_id')::uuid
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ───────────────────────────────────────────────────────────────────────────
-- 17. REALTIME
-- ───────────────────────────────────────────────────────────────────────────

ALTER TABLE public.communications        REPLICA IDENTITY FULL;
ALTER TABLE public.daily_attendance      REPLICA IDENTITY FULL;
ALTER TABLE public.absence_notifications REPLICA IDENTITY FULL;
ALTER TABLE public.alerts                REPLICA IDENTITY FULL;

ALTER PUBLICATION supabase_realtime ADD TABLE public.communications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_attendance;
ALTER PUBLICATION supabase_realtime ADD TABLE public.absence_notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts;

-- ───────────────────────────────────────────────────────────────────────────
-- 18. RLS
-- ───────────────────────────────────────────────────────────────────────────

DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND c.relname NOT IN ('spatial_ref_sys')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Perfil propio
CREATE POLICY profiles_self ON public.profiles
  FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE USING (id = auth.uid());
CREATE POLICY profiles_org_read ON public.profiles
  FOR SELECT USING (public.is_staff() AND organization_id = public.get_user_organization_id());
CREATE POLICY profiles_admin_all ON public.profiles
  FOR ALL USING (public.is_admin() AND organization_id = public.get_user_organization_id())
  WITH CHECK (organization_id = public.get_user_organization_id());

CREATE POLICY organizations_read ON public.organizations
  FOR SELECT USING (id = public.get_user_organization_id());
CREATE POLICY organizations_admin ON public.organizations
  FOR UPDATE USING (public.is_admin() AND id = public.get_user_organization_id());

-- Tablas con organization_id directo: staff lee, admin escribe.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'courses','centers','activities','activity_groups','children','families',
    'staff','incidents','alerts','communications','documents','document_templates',
    'enrollments','enrollment_requests','enrollment_charges','invoices','payments',
    'sepa_batches','discount_codes','special_days','events','inventory_items',
    'transport_routes','daily_snapshots','notifications'
  ])
  LOOP
    EXECUTE format($f$
      CREATE POLICY %I ON public.%I FOR SELECT
        USING (public.is_staff() AND organization_id = public.get_user_organization_id());
      CREATE POLICY %I ON public.%I FOR ALL
        USING (public.is_admin() AND organization_id = public.get_user_organization_id())
        WITH CHECK (organization_id = public.get_user_organization_id());
    $f$, t || '_staff_read', t, t || '_admin_all', t);
  END LOOP;
END $$;

-- Los monitores necesitan escribir asistencia e incidencias
CREATE POLICY daily_attendance_staff_read ON public.daily_attendance
  FOR SELECT USING (public.is_staff());
CREATE POLICY daily_attendance_staff_write ON public.daily_attendance
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY incidents_monitor_insert ON public.incidents
  FOR INSERT WITH CHECK (public.is_staff() AND organization_id = public.get_user_organization_id());

CREATE POLICY staff_assignments_read ON public.staff_assignments
  FOR SELECT USING (public.is_staff());
CREATE POLICY staff_assignments_admin ON public.staff_assignments
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY billing_periods_staff_read ON public.billing_periods
  FOR SELECT USING (public.is_staff());
CREATE POLICY billing_periods_admin ON public.billing_periods
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Familias: acceso a sus propios datos vía is_parent_of_child()
CREATE POLICY children_parent_read ON public.children
  FOR SELECT USING (public.is_parent_of_child(id));
CREATE POLICY child_medical_parent ON public.child_medical_info
  FOR ALL USING (public.is_parent_of_child(child_id))
  WITH CHECK (public.is_parent_of_child(child_id));
CREATE POLICY enrollments_parent_read ON public.enrollments
  FOR SELECT USING (public.is_parent_of_child(child_id));
CREATE POLICY attendance_parent_read ON public.daily_attendance
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.enrollments e
    WHERE e.id = daily_attendance.enrollment_id AND public.is_parent_of_child(e.child_id)));
CREATE POLICY absence_parent_read ON public.absence_notifications
  FOR SELECT USING (public.is_parent_of_child(child_id));
CREATE POLICY families_own ON public.families
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY families_own_update ON public.families
  FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY children_families_read ON public.children_families
  FOR SELECT USING (public.is_staff() OR public.is_parent_of_child(child_id));
CREATE POLICY children_families_admin ON public.children_families
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY communications_parent ON public.communications
  FOR SELECT USING (
    from_user_id = auth.uid()
    OR to_user_id = auth.uid()
    OR to_role = 'parent'
    OR (child_id IS NOT NULL AND public.is_parent_of_child(child_id)));
CREATE POLICY communications_parent_insert ON public.communications
  FOR INSERT WITH CHECK (from_user_id = auth.uid());
CREATE POLICY invoices_parent_read ON public.invoices
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.families f WHERE f.id = invoices.family_id AND f.user_id = auth.uid()));
CREATE POLICY documents_parent ON public.documents
  FOR ALL USING (child_id IS NOT NULL AND public.is_parent_of_child(child_id))
  WITH CHECK (child_id IS NOT NULL AND public.is_parent_of_child(child_id));

-- Catálogo público: el portal de inscripción lee actividades y grupos publicados
CREATE POLICY activities_public_read ON public.activities
  FOR SELECT TO anon USING (is_visible AND is_active);
CREATE POLICY activity_groups_public_read ON public.activity_groups
  FOR SELECT TO anon USING (is_published AND status IN ('open','running'));
CREATE POLICY centers_public_read ON public.centers
  FOR SELECT TO anon USING (is_published AND is_active);
CREATE POLICY enrollment_requests_public_insert ON public.enrollment_requests
  FOR INSERT TO anon WITH CHECK (true);

-- Restantes tablas hijas: solo personal
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'authorizations','authorized_pickups','siblings','staff_availability',
    'pickup_requests','discount_code_usages','inventory_movements',
    'transport_trips','transport_passengers','push_subscriptions','audit_log'
  ])
  LOOP
    EXECUTE format($f$
      CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_staff());
      CREATE POLICY %I ON public.%I FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
    $f$, t || '_staff_read', t, t || '_admin_all', t);
  END LOOP;
END $$;

CREATE POLICY push_subscriptions_own ON public.push_subscriptions
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY child_medical_staff ON public.child_medical_info
  FOR SELECT USING (public.is_staff());
CREATE POLICY child_medical_admin ON public.child_medical_info
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY absence_staff ON public.absence_notifications
  FOR SELECT USING (public.is_staff());
CREATE POLICY absence_admin ON public.absence_notifications
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
