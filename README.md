# Llumya

> On cada infant descobreix la seva llum.

Gestión de actividades extraescolares: catálogo de actividades, centros,
inscripciones, asistencia y facturación mensual.

## Puesta en marcha

```bash
npm install
cp .env.example .env    # rellenar VITE_SUPABASE_ANON_KEY
npm run dev
```

## Base de datos

`schema.sql` crea el esquema completo sobre un proyecto Supabase vacío: enums,
tablas, funciones, triggers, realtime y políticas RLS.

```bash
# Opción A — CLI de Supabase
supabase db push

# Opción B — pegar schema.sql en el SQL Editor del dashboard
```

Después hay que sembrar la organización y el primer usuario administrador:

```sql
insert into organizations (name, slug, invoice_prefix)
values ('Llumya', 'llumya', 'LLU');
-- crear el usuario en Auth y luego asignarle organización y rol admin en profiles
```

## Correo (Resend)

Las claves del frontend y las del servidor van en ficheros distintos:

```bash
# Frontend — acaba en el bundle, nada aquí es secreto
cp .env.example .env

# Edge Functions — vive en el servidor de Supabase
cp supabase/functions/.env.example supabase/functions/.env
supabase secrets set --env-file supabase/functions/.env
supabase functions deploy send-email
```

Antes de enviar hay que verificar el dominio en Resend → Domains, añadiendo al
DNS los tres registros que indica (TXT de propiedad, TXT de DKIM y MX de
rebotes). Hasta que aparezca como *Verified*, todo envío se rechaza.

## Estructura

```
src/
  components/
    activities/DeployActivityModal.tsx   alta/baja masiva en centros
    layout/MainLayout.tsx                carga inicial y navegación
    guards/RoleGuard.tsx
  pages/
    activities/    catálogo global (crear, editar, desplegar)
    centers/       centros y su oferta del curso
    dashboard/
    auth/
  lib/
    supabase.ts
    activityTypes.ts   pilares de marca, colores, formateo de horarios
  stores/dataStore.ts  Zustand con persist
  types/index.ts       alineado 1:1 con schema.sql
  _legacy/             pantallas de campmanager pendientes de portar
```

## Estado

Portado y funcionando:

- Esquema completo con alta/baja masiva de actividades en centros y facturación
  mensual prorrateada
- Catálogo de actividades y ficha de centro
- Panel, autenticación y navegación

Pendiente de portar desde `src/_legacy/` (el código de referencia está ahí):

- Niños, familias e inscripciones
- Asistencia diaria y notificación de ausencias
- Facturación: pantallas sobre `enrollment_charges` / `invoices`
- Personal y planificador
- Incidencias, alertas y comunicaciones
- Portal de familias e inscripción pública
- Plataforma educativa online (fase posterior)

---

Desarrollado por [Maguitech](https://maguitech.com).
