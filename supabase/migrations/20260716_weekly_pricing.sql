-- ═══════════════════════════════════════════════════════════════════════════
-- PRECIOS REALES 2026 (QUOTES-ESTIUELNASPINOTXO2026.pdf)
-- Modelo SEMANAL: cuota por semana y servicio, packs 6/8 semanas, cuotas
-- especiales (hermanos 2º+ / monoparental / numerosa), esporádicos y extras.
--
-- Cuadro de precios (Acollida · Matins · Menjador · Tardes):
--   Semana 1 (22-26 jun, 4 días):  12 / 46 / 33 / 20
--   Semana normal julio:           15 / 57 / 41 / 25
--   Agosto y especiales≥3ª sem:    15 / 52 / 41 / 25
--   Pack 6 sem (total):            82 / 321 / 233 / 140  (especial M=301)
--   Pack 8 sem (total):           102 / 425 / 305 / 180  (especial M=405)
--   Esporádico (día):              4 / — / 8,70 / 7
--   Extras: camiseta +5€ · vivac 11€ · no escolar +5€ (Bosc/StV) · matrícula Tramolla 25€
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Precios en services: semanal (base) + día (esporádico/walk-in)
UPDATE services SET price_per_week = 15,  price_per_day = 4    WHERE code = 'ACOLLIDA';
UPDATE services SET price_per_week = 57,  price_per_day = 0    WHERE code = 'MATINS';
UPDATE services SET price_per_week = 41,  price_per_day = 8.70 WHERE code = 'MENJADOR';
UPDATE services SET price_per_week = 25,  price_per_day = 7    WHERE code = 'TARDAS';

-- 2) Columnas nuevas
ALTER TABLE children
    ADD COLUMN IF NOT EXISTS non_school boolean NOT NULL DEFAULT false,   -- no escolar del centro (cuota +5€ Bosc/StV)
    ADD COLUMN IF NOT EXISTS vivac boolean NOT NULL DEFAULT false,        -- vivac 16/7 (11€)
    ADD COLUMN IF NOT EXISTS pack_type text CHECK (pack_type IN ('pack6','pack8'));  -- reserva de semanas juntas (lo marca Lorena)

ALTER TABLE families
    ADD COLUMN IF NOT EXISTS special_quota boolean NOT NULL DEFAULT false; -- monoparental / familia numerosa

-- El descuento % de hermanos queda sustituido por la cuota especial real
UPDATE discount_settings SET sibling_enabled = false, updated_at = now();

-- 3) Motor central: líneas de facturación por niño y periodo
--    kinds: service | pack_discount | walkin | extra_tshirt | extra_noschool | extra_matricula | extra_vivac
CREATE OR REPLACE FUNCTION public.billing_lines(p_start date, p_end date, p_child uuid DEFAULT NULL)
RETURNS TABLE(
    child_id uuid, camp_id uuid, kind text, service_code text,
    label text, qty numeric, amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
#variable_conflict use_column
BEGIN
    IF public.user_role()::text NOT IN ('super_admin', 'admin') THEN
        RAISE EXCEPTION 'No autorizado';
    END IF;

    RETURN QUERY
    WITH enr AS (
        SELECT e.id AS enrollment_id, e.child_id, e.camp_id
        FROM enrollments e
        WHERE e.status <> 'cancelled' AND (p_child IS NULL OR e.child_id = p_child)
    ),
    -- semanas contratadas (niño × servicio × semana), sin duplicar
    cw AS (
        SELECT DISTINCT e.child_id, e.camp_id, s.code::text AS scode, w.start_date AS ws
        FROM enr e
        JOIN enrollment_services es ON es.enrollment_id = e.enrollment_id
        JOIN weeks w ON w.id = es.week_id
        JOIN services s ON s.id = es.service_id
    ),
    -- orden de semana participada del niño ("a partir de la 3ª semana")
    wrank AS (
        SELECT x.child_id, x.ws, dense_rank() OVER (PARTITION BY x.child_id ORDER BY x.ws) AS rnk
        FROM (SELECT DISTINCT cw.child_id, cw.ws FROM cw) x
    ),
    child_family AS (
        SELECT DISTINCT ON (cf.child_id) cf.child_id, cf.family_id
        FROM children_families cf
        ORDER BY cf.child_id, cf.is_primary DESC NULLS LAST
    ),
    -- hermanos: orden por edad entre los niños de la familia con alguna semana contratada
    sib AS (
        SELECT p.child_id,
               row_number() OVER (PARTITION BY cf.family_id ORDER BY ch.birth_date ASC NULLS LAST, ch.id) AS srnk
        FROM (SELECT DISTINCT cw2.child_id FROM (
                SELECT DISTINCT e2.child_id FROM enrollments e2
                JOIN enrollment_services es2 ON es2.enrollment_id = e2.id
                WHERE e2.status <> 'cancelled') cw2) p
        JOIN children ch ON ch.id = p.child_id
        LEFT JOIN child_family cf ON cf.child_id = p.child_id
    ),
    special AS (
        SELECT ch.id AS child_id,
               (COALESCE(s.srnk, 1) >= 2 OR COALESCE(f.special_quota, false)) AS is_special
        FROM children ch
        LEFT JOIN sib s ON s.child_id = ch.id
        LEFT JOIN child_family cf ON cf.child_id = ch.id
        LEFT JOIN families f ON f.id = cf.family_id
    ),
    -- precio de cada semana contratada según el cuadro 2026
    priced AS (
        SELECT cw.child_id, cw.camp_id, cw.scode, cw.ws, wr.rnk,
            CASE cw.scode
                WHEN 'ACOLLIDA' THEN CASE WHEN cw.ws = DATE '2026-06-22' THEN 12 ELSE 15 END
                WHEN 'MATINS'   THEN CASE WHEN cw.ws = DATE '2026-06-22' THEN 46
                                          WHEN cw.ws >= DATE '2026-08-01' THEN 52
                                          WHEN sp.is_special AND wr.rnk >= 3 THEN 52
                                          ELSE 57 END
                WHEN 'MENJADOR' THEN CASE WHEN cw.ws = DATE '2026-06-22' THEN 33 ELSE 41 END
                WHEN 'TARDAS'   THEN CASE WHEN cw.ws = DATE '2026-06-22' THEN 20 ELSE 25 END
                ELSE 0
            END::numeric AS wprice
        FROM cw
        JOIN wrank wr ON wr.child_id = cw.child_id AND wr.ws = cw.ws
        LEFT JOIN special sp ON sp.child_id = cw.child_id
    ),
    -- primera semana contratada (para extras de inscripción)
    first_week AS (
        SELECT cw.child_id, min(cw.ws) AS fws FROM cw GROUP BY cw.child_id
    ),
    child_camp AS (
        SELECT DISTINCT ON (e.child_id) e.child_id, e.camp_id, ca.name AS camp_name
        FROM enr e JOIN camps ca ON ca.id = e.camp_id
        ORDER BY e.child_id
    ),
    -- ── Líneas ──
    l_service AS (
        SELECT p.child_id, p.camp_id, 'service'::text AS kind, p.scode,
               NULL::text AS label, count(*)::numeric AS qty, sum(p.wprice) AS amount
        FROM priced p
        WHERE p.ws BETWEEN p_start AND p_end
        GROUP BY p.child_id, p.camp_id, p.scode
    ),
    l_pack AS (
        SELECT p.child_id, (min(cc.camp_id::text))::uuid AS camp_id, 'pack_discount'::text, p.scode,
               (CASE ch.pack_type WHEN 'pack6' THEN 'Pack 6 setmanes' ELSE 'Pack 8 setmanes' END)::text,
               1::numeric,
               -- descuento = suma semanas del pack − total pack
               (CASE ch.pack_type
                   WHEN 'pack6' THEN sum(p.wprice) - (CASE p.scode
                        WHEN 'ACOLLIDA' THEN 82 WHEN 'MATINS' THEN CASE WHEN bool_or(sp.is_special) THEN 301 ELSE 321 END
                        WHEN 'MENJADOR' THEN 233 WHEN 'TARDAS' THEN 140 ELSE 0 END)
                   WHEN 'pack8' THEN sum(p.wprice) - (CASE p.scode
                        WHEN 'ACOLLIDA' THEN 102 WHEN 'MATINS' THEN CASE WHEN bool_or(sp.is_special) THEN 405 ELSE 425 END
                        WHEN 'MENJADOR' THEN 305 WHEN 'TARDAS' THEN 180 ELSE 0 END)
                   ELSE 0 END) * -1 AS amount
        FROM priced p
        JOIN children ch ON ch.id = p.child_id AND ch.pack_type IS NOT NULL
        LEFT JOIN special sp ON sp.child_id = p.child_id
        JOIN child_camp cc ON cc.child_id = p.child_id
        JOIN first_week fw ON fw.child_id = p.child_id
        WHERE p.ws BETWEEN DATE '2026-06-22'
              AND (CASE ch.pack_type WHEN 'pack6' THEN DATE '2026-07-31' ELSE DATE '2026-08-14' END)
          AND fw.fws BETWEEN p_start AND p_end          -- se emite en el periodo de la 1ª semana
        GROUP BY p.child_id, p.scode, ch.pack_type
        HAVING count(DISTINCT p.ws) >= (CASE (min(ch.pack_type::text)) WHEN 'pack6' THEN 6 ELSE 8 END)
           AND (CASE min(ch.pack_type::text)
                   WHEN 'pack6' THEN sum(p.wprice) - (CASE p.scode
                        WHEN 'ACOLLIDA' THEN 82 WHEN 'MATINS' THEN CASE WHEN bool_or(sp.is_special) THEN 301 ELSE 321 END
                        WHEN 'MENJADOR' THEN 233 WHEN 'TARDAS' THEN 140 ELSE 0 END)
                   ELSE sum(p.wprice) - (CASE p.scode
                        WHEN 'ACOLLIDA' THEN 102 WHEN 'MATINS' THEN CASE WHEN bool_or(sp.is_special) THEN 405 ELSE 425 END
                        WHEN 'MENJADOR' THEN 305 WHEN 'TARDAS' THEN 180 ELSE 0 END) END) > 0
    ),
    l_walkin AS (
        SELECT e.child_id, e.camp_id, 'walkin'::text, s.code::text,
               ('Esporàdic ' || s.name)::text, count(*)::numeric,
               (count(*) * COALESCE(s.price_per_day, 0))::numeric
        FROM enr e
        JOIN daily_attendance da ON da.enrollment_id = e.enrollment_id
        JOIN services s ON s.id = da.service_id
        WHERE da.date BETWEEN p_start AND p_end
          AND da.status IN ('present', 'late') AND da.non_contracted = true
        GROUP BY e.child_id, e.camp_id, s.code, s.name, s.price_per_day
    ),
    l_tshirt AS (
        SELECT ch.id, cc.camp_id, 'extra_tshirt'::text, NULL::text,
               'Samarretes addicionals'::text,
               cardinality(ch.extra_tshirt_sizes)::numeric,
               (cardinality(ch.extra_tshirt_sizes) * 5)::numeric
        FROM children ch
        JOIN first_week fw ON fw.child_id = ch.id AND fw.fws BETWEEN p_start AND p_end
        JOIN child_camp cc ON cc.child_id = ch.id
        WHERE cardinality(COALESCE(ch.extra_tshirt_sizes, '{}')) > 0
          AND (p_child IS NULL OR ch.id = p_child)
    ),
    l_noschool AS (
        SELECT ch.id, cc.camp_id, 'extra_noschool'::text, NULL::text,
               'Quota única no escolar'::text, 1::numeric, 5::numeric
        FROM children ch
        JOIN first_week fw ON fw.child_id = ch.id AND fw.fws BETWEEN p_start AND p_end
        JOIN child_camp cc ON cc.child_id = ch.id
        WHERE ch.non_school = true
          AND (cc.camp_name ILIKE '%bosc%' OR cc.camp_name ILIKE '%vi_ens%')
          AND (p_child IS NULL OR ch.id = p_child)
    ),
    l_matricula AS (
        SELECT ch.id, cc.camp_id, 'extra_matricula'::text, NULL::text,
               'Matrícula La Tramolla'::text, 1::numeric, 25::numeric
        FROM children ch
        JOIN first_week fw ON fw.child_id = ch.id AND fw.fws BETWEEN p_start AND p_end
        JOIN child_camp cc ON cc.child_id = ch.id
        WHERE cc.camp_name ILIKE '%tramolla%'
          AND (p_child IS NULL OR ch.id = p_child)
    ),
    l_vivac AS (
        SELECT ch.id, cc.camp_id, 'extra_vivac'::text, NULL::text,
               'Vivac a l''escola (16/7)'::text, 1::numeric, 11::numeric
        FROM children ch
        JOIN child_camp cc ON cc.child_id = ch.id
        WHERE ch.vivac = true
          AND DATE '2026-07-16' BETWEEN p_start AND p_end
          AND (p_child IS NULL OR ch.id = p_child)
    )
    SELECT * FROM l_service
    UNION ALL SELECT * FROM l_pack
    UNION ALL SELECT * FROM l_walkin
    UNION ALL SELECT * FROM l_tshirt
    UNION ALL SELECT * FROM l_noschool
    UNION ALL SELECT * FROM l_matricula
    UNION ALL SELECT * FROM l_vivac;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.billing_lines(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_lines(date, date, uuid) TO authenticated;

-- 4) billing_summary v4: agrega billing_lines + beca + descuento manual
DROP FUNCTION IF EXISTS public.billing_summary(date, date, uuid);
CREATE FUNCTION public.billing_summary(p_start date, p_end date, p_camp_id uuid DEFAULT NULL)
RETURNS TABLE(
    child_id uuid, first_name text, last_name text,
    camp_id uuid, camp_name text, group_name text,
    weeks int, walkin_days int, walkin_amount numeric, gross numeric,
    beca_type text, beca_value numeric, beca_amount numeric,
    manual_type text, manual_value numeric, manual_amount numeric,
    discount_total numeric, total numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
#variable_conflict use_column
BEGIN
    IF public.user_role()::text NOT IN ('super_admin', 'admin') THEN
        RAISE EXCEPTION 'No autorizado';
    END IF;

    RETURN QUERY
    WITH lines AS (
        SELECT * FROM billing_lines(p_start, p_end, NULL)
    ),
    agg AS (
        SELECT l.child_id, min(l.camp_id::text)::uuid AS camp_id,
               COALESCE(sum(l.qty) FILTER (WHERE l.kind = 'service'), 0)::int AS weeks,
               COALESCE(sum(l.qty) FILTER (WHERE l.kind = 'walkin'), 0)::int AS walkin_days,
               COALESCE(sum(l.amount) FILTER (WHERE l.kind = 'walkin'), 0) AS walkin_amount,
               sum(l.amount) AS gross
        FROM lines l
        GROUP BY l.child_id
        HAVING sum(l.amount) <> 0
    )
    SELECT
        a.child_id, ch.first_name::text, ch.last_name::text,
        a.camp_id, ca.name::text, cg.group_name,
        a.weeks, a.walkin_days, a.walkin_amount, a.gross,
        ch.scholarship_type::text, COALESCE(ch.scholarship_value, 0), b.beca_amount,
        COALESCE(adj.discount_type, 'amount'), COALESCE(adj.discount_value, 0), m.manual_amount,
        LEAST(a.gross, b.beca_amount + m.manual_amount) AS discount_total,
        a.gross - LEAST(a.gross, b.beca_amount + m.manual_amount) AS total
    FROM agg a
    JOIN children ch ON ch.id = a.child_id
    JOIN camps ca ON ca.id = a.camp_id
    LEFT JOIN LATERAL (
        SELECT g.name::text AS group_name
        FROM enrollments e2 LEFT JOIN groups g ON g.id = e2.group_id
        WHERE e2.child_id = a.child_id AND e2.camp_id = a.camp_id AND e2.status <> 'cancelled' LIMIT 1
    ) cg ON true
    LEFT JOIN billing_adjustments adj
        ON adj.child_id = a.child_id AND adj.period_start = p_start AND adj.period_end = p_end
    CROSS JOIN LATERAL (
        SELECT CASE WHEN ch.scholarship_type = 'percent' THEN round(a.gross * COALESCE(ch.scholarship_value,0) / 100, 2)
                    WHEN ch.scholarship_type = 'amount'  THEN LEAST(COALESCE(ch.scholarship_value,0), a.gross)
                    ELSE 0 END AS beca_amount
    ) b
    CROSS JOIN LATERAL (
        SELECT CASE WHEN adj.discount_type = 'percent' THEN round(a.gross * COALESCE(adj.discount_value,0) / 100, 2)
                    ELSE LEAST(COALESCE(adj.discount_value,0), a.gross) END AS manual_amount
    ) m
    WHERE (p_camp_id IS NULL OR a.camp_id = p_camp_id)
    ORDER BY ca.name, ch.last_name, ch.first_name;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.billing_summary(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_summary(date, date, uuid) TO authenticated;

-- 5) billing_invoice v2: devuelve las líneas del niño (nuevo formato)
DROP FUNCTION IF EXISTS public.billing_invoice(uuid, date, date);
CREATE FUNCTION public.billing_invoice(p_child_id uuid, p_start date, p_end date)
RETURNS TABLE(kind text, service_code text, label text, qty numeric, amount numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
    IF public.user_role()::text NOT IN ('super_admin', 'admin') THEN
        RAISE EXCEPTION 'No autorizado';
    END IF;
    RETURN QUERY
    SELECT l.kind, l.service_code, l.label, l.qty, l.amount
    FROM billing_lines(p_start, p_end, p_child_id) l
    ORDER BY CASE l.kind WHEN 'service' THEN 1 WHEN 'pack_discount' THEN 2 WHEN 'walkin' THEN 3 ELSE 4 END, l.service_code;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.billing_invoice(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_invoice(uuid, date, date) TO authenticated;

-- 6) Catálogo público: exponer precio semanal
CREATE OR REPLACE FUNCTION public.get_enrollment_catalog()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_org uuid; v_enabled boolean; v_result jsonb;
BEGIN
    SELECT organization_id, public_enrollment_enabled INTO v_org, v_enabled
    FROM portal_settings ORDER BY updated_at DESC LIMIT 1;
    IF v_org IS NULL OR v_enabled IS NOT TRUE THEN
        RETURN jsonb_build_object('enabled', false);
    END IF;
    SELECT jsonb_build_object(
        'enabled', true,
        'organization_id', v_org,
        'camps', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', c.id, 'name', c.name,
                'weeks', COALESCE((
                    SELECT jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name,
                        'start_date', w.start_date, 'end_date', w.end_date) ORDER BY w.start_date)
                    FROM weeks w WHERE w.camp_id = c.id), '[]'::jsonb)
            ) ORDER BY c.name)
            FROM camps c JOIN seasons s ON s.id = c.season_id
            WHERE s.organization_id = v_org AND c.is_published = true), '[]'::jsonb),
        'services', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', sv.id, 'code', sv.code, 'name', sv.name,
                'price_per_day', sv.price_per_day,
                'price_per_week', sv.price_per_week,
                'time_start', sv.time_start, 'time_end', sv.time_end
            ) ORDER BY sv.sort_order NULLS LAST, sv.time_start)
            FROM services sv WHERE sv.organization_id = v_org AND sv.is_active = true), '[]'::jsonb)
    ) INTO v_result;
    RETURN v_result;
END;
$function$;

-- 7) public_enroll: total estimado con precio semanal (semana 1 especial)
--    (solo cambia el cálculo de v_total; el resto de la función se mantiene)
--    NOTA: se reemplaza la línea del bucle de servicios:
--      antes:  v_total := v_total + días × price_per_day
--      ahora:  v_total := v_total + precio_semana(código, start_date_semana)
CREATE OR REPLACE FUNCTION public.portal_week_price(p_code text, p_ws date)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $function$
    SELECT CASE p_code
        WHEN 'ACOLLIDA' THEN CASE WHEN p_ws = DATE '2026-06-22' THEN 12 ELSE 15 END
        WHEN 'MATINS'   THEN CASE WHEN p_ws = DATE '2026-06-22' THEN 46
                                  WHEN p_ws >= DATE '2026-08-01' THEN 52 ELSE 57 END
        WHEN 'MENJADOR' THEN CASE WHEN p_ws = DATE '2026-06-22' THEN 33 ELSE 41 END
        WHEN 'TARDAS'   THEN CASE WHEN p_ws = DATE '2026-06-22' THEN 20 ELSE 25 END
        ELSE 0 END::numeric;
$function$;

-- 8) public_enroll con total semanal
CREATE OR REPLACE FUNCTION public.public_enroll(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_org uuid;
    v_enabled boolean;
    v_family jsonb := p_payload->'family';
    v_user uuid := NULLIF(p_payload->>'user_id','')::uuid;
    v_family_id uuid;
    v_child jsonb;
    v_child_id uuid;
    v_med jsonb;
    v_enr jsonb;
    v_enr_id uuid;
    v_svc jsonb;
    v_days int[];
    v_age int;
    v_ref date;
    v_group uuid;
    v_total numeric := 0;
    v_child_ids uuid[] := '{}';
    v_ws date;
    v_code text;
BEGIN
    SELECT organization_id, public_enrollment_enabled INTO v_org, v_enabled
    FROM portal_settings ORDER BY updated_at DESC LIMIT 1;
    IF v_org IS NULL OR v_enabled IS NOT TRUE THEN
        RAISE EXCEPTION 'El portal de inscripción no está activo';
    END IF;

    INSERT INTO families (organization_id, primary_contact_name, primary_contact_relationship,
        email, email_secondary, phone1, phone2, address, city, postal_code, country,
        emergency_contact_name, emergency_contact_phone, user_id, portal_access_enabled, preferred_language, internal_notes)
    VALUES (v_org,
        COALESCE(v_family->>'primary_contact_name',''),
        COALESCE(v_family->>'primary_contact_relationship','tutor'),
        NULLIF(v_family->>'email',''), NULLIF(v_family->>'email_secondary',''),
        NULLIF(v_family->>'phone1',''), NULLIF(v_family->>'phone2',''),
        NULLIF(v_family->>'address',''), NULLIF(v_family->>'city',''), NULLIF(v_family->>'postal_code',''),
        'España',
        NULLIF(v_family->>'emergency_contact_name',''), NULLIF(v_family->>'emergency_contact_phone',''),
        v_user, (v_user IS NOT NULL), 'ca',
        CASE WHEN COALESCE(v_family->>'authorized_pickups','')<>'' THEN 'Autoritzats recollida: '||(v_family->>'authorized_pickups') ELSE NULL END)
    RETURNING id INTO v_family_id;

    IF v_user IS NOT NULL THEN
        UPDATE profiles SET organization_id = v_org, role = 'parent' WHERE id = v_user;
    END IF;

    FOR v_child IN SELECT jsonb_array_elements(p_payload->'children') LOOP
        INSERT INTO children (organization_id, first_name, last_name, birth_date, school, grade, tshirt_size, extra_tshirt_sizes, notes, is_active)
        VALUES (v_org,
            COALESCE(v_child->>'first_name',''), COALESCE(v_child->>'last_name',''),
            NULLIF(v_child->>'birth_date','')::date,
            NULLIF(v_child->>'school',''), LEFT(COALESCE(v_child->>'grade',''),20),
            LEFT(COALESCE(v_child->>'tshirt_size',''),20),
            ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_child->'extra_tshirt_sizes','[]'::jsonb))),
            NULLIF(v_child->>'notes',''), true)
        RETURNING id INTO v_child_id;
        v_child_ids := v_child_ids || v_child_id;

        INSERT INTO children_families (child_id, family_id, is_primary, can_pickup, relationship)
        VALUES (v_child_id, v_family_id, true, true, COALESCE(v_family->>'primary_contact_relationship','tutor'));

        v_med := v_child->'medical';
        IF v_med IS NOT NULL AND (
            jsonb_array_length(COALESCE(v_med->'allergies','[]'::jsonb)) > 0
            OR jsonb_array_length(COALESCE(v_med->'medications','[]'::jsonb)) > 0
            OR COALESCE((v_med->>'chronic')::boolean, false)
            OR COALESCE(v_med->>'allergies_details','') <> ''
        ) THEN
            INSERT INTO child_medical_info (child_id, allergies, allergies_details, medications, medical_conditions, vaccinations_complete)
            VALUES (v_child_id,
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_med->'allergies','[]'::jsonb))),
                NULLIF(v_med->>'allergies_details',''),
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_med->'medications','[]'::jsonb))),
                CASE WHEN COALESCE((v_med->>'chronic')::boolean, false) THEN ARRAY[COALESCE(v_med->>'chronic_details','')] ELSE '{}'::text[] END,
                COALESCE((v_med->>'vaccinations_complete')::boolean, false));
        END IF;

        FOR v_enr IN SELECT jsonb_array_elements(v_child->'enrollments') LOOP
            SELECT make_date(EXTRACT(YEAR FROM min(w.start_date))::int, 7, 1)
            INTO v_ref
            FROM jsonb_array_elements(v_enr->'services') sv
            JOIN weeks w ON w.id = (sv->>'week_id')::uuid;
            IF v_ref IS NULL THEN v_ref := make_date(EXTRACT(YEAR FROM now())::int, 7, 1); END IF;

            v_age := CASE WHEN NULLIF(v_child->>'birth_date','') IS NOT NULL
                          THEN date_part('year', age(v_ref, (v_child->>'birth_date')::date))::int
                          ELSE NULL END;

            v_group := NULL;
            IF v_age IS NOT NULL THEN
                SELECT g.id INTO v_group FROM groups g
                WHERE g.camp_id = (v_enr->>'camp_id')::uuid
                  AND g.age_min IS NOT NULL AND g.age_max IS NOT NULL
                  AND v_age >= g.age_min AND v_age <= g.age_max
                LIMIT 1;
            END IF;

            INSERT INTO enrollments (organization_id, child_id, camp_id, status, group_id, enrollment_source)
            VALUES (v_org, v_child_id, (v_enr->>'camp_id')::uuid, 'confirmed', v_group, 'portal')
            RETURNING id INTO v_enr_id;

            FOR v_svc IN SELECT jsonb_array_elements(v_enr->'services') LOOP
                v_days := ARRAY(SELECT (jsonb_array_elements_text(v_svc->'days'))::int);
                IF array_length(v_days, 1) IS NULL THEN v_days := ARRAY[1,2,3,4,5]; END IF;
                INSERT INTO enrollment_services (enrollment_id, service_id, week_id, days)
                VALUES (v_enr_id, (v_svc->>'service_id')::uuid, (v_svc->>'week_id')::uuid, v_days);

                -- Total estimado: cuota SEMANAL según cuadro 2026
                SELECT s.code::text, w.start_date INTO v_code, v_ws
                FROM services s, weeks w
                WHERE s.id = (v_svc->>'service_id')::uuid AND w.id = (v_svc->>'week_id')::uuid;
                v_total := v_total + portal_week_price(v_code, v_ws);
            END LOOP;
        END LOOP;
    END LOOP;

    UPDATE families
    SET internal_notes = COALESCE(internal_notes || ' · ', '') ||
        'Inscripción portal · pago: ' || COALESCE(p_payload->>'payment_method','manual') || ' · total estimado: ' || v_total || '€'
    WHERE id = v_family_id;

    RETURN jsonb_build_object('family_id', v_family_id, 'child_ids', to_jsonb(v_child_ids), 'total', v_total);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.public_enroll(jsonb) TO anon, authenticated;
