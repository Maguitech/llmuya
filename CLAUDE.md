# CLAUDE.md

Guía para Claude Code (claude.ai/code) al trabajar en este repositorio.

## Comandos

```bash
npm run dev       # Servidor de desarrollo (Vite, localhost:5173)
npm run build     # Comprobación TypeScript + build de producción
npm run lint      # ESLint
npm run preview   # Previsualizar el build
```

No hay suite de tests. Verificar los cambios a mano en el servidor de desarrollo.

## Qué es Llumya

Empresa de **actividades extraescolares**. Trabaja en centros (escuelas, AMPAs,
equipamientos municipales) donde imparte actividades a lo largo del curso escolar.
Los cinco pilares de la marca, tal como aparecen en el logotipo, son:

| Pilar | `activity_type` | Color |
|---|---|---|
| Extraescolars | `extraescolar` | `#3aa8a0` teal |
| Animacions | `animacion` | `#ef6b4f` coral |
| Esdeveniments | `evento` | `#8b6bb1` morado |
| Casals i colònies | `casal` | `#8fb03e` verde |
| Tallers i joc | `taller`, `juego` | `#f5b83d` ámbar |

Además existen `servicio` (acogida, permanencias) y `online_course`, este último
**reservado para la plataforma educativa online, que es una fase posterior**: el
enum ya lo contempla pero no hay nada implementado.

## Origen del código

Es un port de `campmanager` (campamentos de verano). El mapeo de dominio es:

| campmanager | Llumya | Cambio |
|---|---|---|
| `seasons` | `courses` | Curso escolar (2026-2027), no temporada de verano |
| `camps` | `centers` | Centro permanente. **Ahora sí tiene `organization_id` directo** |
| `weeks` | `billing_periods` | Meses del curso, no semanas de campamento |
| `groups` | `activity_groups` | Instancia de una actividad en un centro |
| `services` | `activities` | Catálogo global de lo que Llumya oferta |
| `enrollment_services` | `enrollment_charges` | Cargo mensual, no servicio por semana |

`src/_legacy/` conserva las pantallas de campmanager aún **sin portar**. Está
excluido de `tsconfig.app.json` y no entra en el build. Sirve de referencia al
adaptar cada pantalla; al portar una, sácala de ahí y bórrala del legacy.

## Arquitectura

**Stack:** React 19 + TypeScript + Vite · Tailwind CSS v4 · React Router v7 (SPA)
· Supabase (Postgres + RLS + Edge Functions) · Zustand con `persist` · Lucide React

**Multi-tenant:** todo cuelga de `organizations` y RLS lo fuerza en la base de datos.

### Modelo de datos: el eje del dominio

```
courses (curso escolar)
  └── billing_periods (meses)

centers (permanentes)          activities (catálogo global)
        └──────────┬───────────────────┘
                   ▼
            activity_groups          ← horario, aforo, monitor y precio propios
                   ▼
              enrollments            ← un niño en un grupo
                   ├── daily_attendance
                   └── enrollment_charges → invoices
```

Un **niño** tiene tantas inscripciones como actividades haga. Cada inscripción
congela su precio (`unit_price`) en el momento del alta.

### Alta y baja masiva en centros

Es el requisito diferencial del proyecto. Se resuelve con dos funciones
`SECURITY DEFINER` en Postgres, no en cliente:

- `deploy_activity_to_centers(activity, course, center_ids, weekdays, …)` —
  crea un `activity_group` por centro. **Idempotente**: si ya existe uno con el
  mismo nombre para ese centro/curso/actividad, no lo duplica. `center_ids = NULL`
  significa *todos los centros activos*.
- `withdraw_activity_from_centers(activity, course, center_ids, force)` —
  elimina los grupos sin inscripciones; los que tienen niños inscritos solo se
  cancelan si se pasa `force`, y si no, se devuelven como `skipped` para que la
  interfaz avise.

La UI vive en `src/components/activities/DeployActivityModal.tsx` y se lanza
desde el catálogo.

### Facturación mensual

- `generate_period_charges(billing_period_id)` genera los cargos de un mes para
  todas las inscripciones activas. **Prorratea** el primer y último mes contando
  las sesiones reales del grupo (`count_group_sessions`, que descuenta los
  `special_days` cerrados) frente a las del mes completo.
- `generate_period_invoices(billing_period_id)` agrupa los cargos pendientes en
  una factura por familia y consume `organizations.next_invoice_number`.
- Los cargos ya facturados quedan con `is_locked = true` y regenerar el periodo
  no los toca.
- Los datos de domiciliación (IBAN, mandato SEPA) están en `families`, no en el niño.

### Flujo de datos

1. `MainLayout.tsx` hace una única carga con `Promise.allSettled` al iniciar
   sesión y llena el store de Zustand. Las páginas **leen del store**, no
   consultan Supabase por su cuenta salvo datos volátiles (asistencia del día).
2. **Escritura:** primero Supabase, después el store. Nunca optimista sin confirmar.
3. El **curso activo** (`currentCourseId`) filtra casi todos los selectores del
   store. El selector del header lo cambia.

### Auth y roles

`AuthContext` envuelve el auth de Supabase. El perfil se lee de `profiles` y se
cachea en `localStorage` (`llumya_user`). La columna **`role`** propia (no la de
Supabase) gobierna el acceso; `RoleGuard` protege las rutas en `App.tsx`.

| Rol | Acceso |
|---|---|
| `super_admin`, `admin`, `coordinator` | UI de administración completa |
| `monitor` | Asistencia, incidencias, comunicaciones, mis grupos |
| `kitchen_staff`, `driver` | Listados de servicio |
| `parent` | Portal de familias |

### Trampas heredadas que siguen aplicando

- **RLS anidada:** una política cuyo `with_check` consulta otra tabla protegida
  falla en silencio. El patrón es encapsularlo en una función `SECURITY DEFINER`
  (`is_parent_of_child()`, `notify_absence()`, `is_admin()`…).
- **Regla de hooks:** nunca llamar a `useState`/`useEffect` después de un `return`
  condicional. Provocó el error #310 de React en producción en campmanager.
- **Fechas:** usar siempre `new Date(y, m-1, d)` o el sufijo `T00:00:00`. Nunca
  `new Date(dateStr)` ni `.toISOString()` para fechas sin hora — el desfase UTC
  en España (UTC+1/+2) las desplaza un día.
- A diferencia de campmanager, **`centers` sí tiene `organization_id`**, así que
  se puede filtrar con `.eq('organization_id', …)` sin rodeos.

### Días de la semana

Siempre **ISO**: 1 = lunes … 7 = domingo, en `smallint[]`. Los helpers están en
`src/lib/activityTypes.ts` (`formatWeekdays`, `WEEKDAY_SHORT`, `SCHOOL_WEEKDAYS`).

### Convenciones de UI

- Tailwind v4. Las clases propias `card`, `card-hover`, `btn-primary`,
  `btn-secondary`, `btn-accent`, `btn-danger`, `input`, `label`, `chip` se definen
  en `src/index.css`.
- La paleta de marca son variables CSS (`--llumya-navy`, `--llumya-teal`…). El
  color de una actividad sale de su tipo salvo que se sobrescriba.
- Idioma de la interfaz: español. La marca y algunos textos públicos, en catalán
  («On cada infant descobreix la seva llum»). i18n con `es`/`ca` en `src/i18n/`.

## SEO local

El portal público es una SPA, así que las páginas que deben rankear se generan
como **HTML estático en el build** (`scripts/generate-seo.mjs`, encadenado en
`npm run build`). No hay SSR: Firebase Hosting sirve ficheros y este contenido
cambia una vez por curso, así que un servidor no aportaría nada.

Se genera una página por población en `/extraescolars/<slug>` más la de comarca.
Son ellas las que compiten por «extraescolars a Mollet»; la home sola no rankea
para un término con población.

Para añadir o cambiar poblaciones se toca **solo `scripts/seo-config.mjs`**: el
sitemap, los enlaces internos y los datos estructurados se recalculan en el
siguiente build. Cada población necesita su propio párrafo `intro` — Google
penaliza el contenido calcado entre páginas locales.

Las actividades de cada página salen de la vista `public_offering`, cruzando
`centers.city` con el nombre de la población. Si una población no tiene centros
con esa ciudad exacta, la página se genera igual con un texto de captación.

`firebase.json` lleva `cleanUrls: true`; los ficheros estáticos tienen prioridad
sobre el rewrite del SPA, así que `/extraescolars/**` se sirve tal cual y el
resto sigue cayendo en `index.html`.

## Correo

El envío pasa siempre por `supabase/functions/_shared/mailer.ts`, que elige
proveedor **por configuración, no por código**:

- si hay `RESEND_API_KEY` → Resend
- si no, y hay `SMTP_HOST` → SMTP (Hostinger)

Así se puede arrancar con el buzón de Hostinger y migrar a Resend sin tocar
las funciones que envían. Todo queda registrado en `email_log` (solo lectura
para admins; escribe la función con la service role key).

Con SMTP hay dos límites que no existen con Resend: el remitente **debe
coincidir con el buzón autenticado** (por eso existe `SMTP_ACCOUNTS`, para
tener varias direcciones), y el tope de destinatarios por envío baja de 50 a
20 porque los buzones compartidos cortan los envíos grandes.

Hay **dos sitios distintos** para las variables y confundirlos es el error
habitual:

| Fichero | Va a | Qué contiene |
|---|---|---|
| `.env` (raíz) | Al navegador, dentro del bundle | `VITE_*`: URL y clave pública de Supabase, Firebase, VAPID pública |
| `supabase/functions/.env` | Al servidor de Supabase | `RESEND_API_KEY`, remitente, VAPID privada |

Nada con `VITE_` es secreto. Las claves de verdad van siempre en el segundo.

```bash
cp supabase/functions/.env.example supabase/functions/.env
# rellenar
supabase secrets set --env-file supabase/functions/.env
supabase functions deploy send-email
```

`EMAIL_DOMAIN` hace de cortafuegos: se rechaza cualquier remitente que no
pertenezca a ese dominio. Resend, además, exige verificar el dominio por DNS
(TXT de propiedad, TXT de DKIM y MX de rebotes) antes de aceptar ningún envío.

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase solo en las
Edge Functions; no hay que declararlos.

## Base de datos

`schema.sql` es el esquema completo y **ejecutable** sobre un proyecto Supabase
vacío (a diferencia del de campmanager, que era solo de referencia). Incluye
enums, tablas, funciones, triggers, realtime y RLS.

Proyecto Supabase de Llumya: `szjtckmsnhvaeatyobxu`. El MCP está declarado en
`.mcp.json` a nivel de proyecto.
