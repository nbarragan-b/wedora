# Wedora

App para organizar la boda entre la pareja y la wedding planner. Un solo código para iOS, Android y web.

- **App:** Expo SDK 58 + expo-router (rutas en `src/app`)
- **Backend:** Supabase (Postgres con RLS, login por código, tiempo real, archivos)
- **Datos en la app:** TanStack Query con caché guardada en el dispositivo
- **Web:** Vercel, como SPA (`vercel.json`)

La arquitectura y las decisiones están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). Lo que falta, en [docs/ROADMAP.md](docs/ROADMAP.md).

## Qué ya funciona

- Login sin contraseña: llega un código por mail (igual en web y teléfono). Mientras no haya SMTP propio, en web también se entra con el link del mail.
- Crear la boda, o sumarse si te invitaron por mail (pareja o planner).
- Rubros propios: agregar, renombrar, ordenar, marcar si hacen falta y ver estimado contra comprometido.
- "Qué falta contratar": cada rubro que falta se resuelve con un proveedor, con un gasto propio ("Lo resolvemos nosotros") o marcándolo como "No lo necesitamos".
- Proveedores con un solo estado (Cotizando, Reservado, Pagado o Descartado) y "Resta" aparte.
- IVA: cada proveedor guarda el precio como lo cotizó ("US$ 3.000 + IVA") y la app suma el IVA (22% o 10%). Presupuesto, saldos y comprometido van siempre con IVA.
- Plan de pagos por proveedor: seña, cuotas y saldo, con vencimiento. Botones rápidos de 30%, 50% y saldo restante. Avisa si los pagos superan el costo.
- Tipo de cambio automático (BROU, con BCU de respaldo) o manual. Cada pago guarda el tipo de cambio del día en que se pagó.
- Cada monto en su moneda, sin convertir: los totales van con una línea por moneda. El equivalente en la otra moneda aparece a pedido (pasando el mouse en web; tocando o manteniendo apretado en el teléfono). En el Inicio y en Presupuesto se puede ver todo "En dólares" o "En pesos": lo pagado al cambio de cada pago y lo pendiente al de hoy.
- Presupuestos: precio total o por persona (con los invitados previstos o los confirmados, y se recalcula solo), qué incluye y qué no, estrellas, validez, seña requerida y el PDF o la foto adjunta. "Comparar" pone lado a lado los que siguen cotizando en un rubro, marca el más barato y el mejor valorado, y "Elegir este" lo contrata.
- Invitados por invitación (familia), de parte de cada uno, con grupos libres, filtros, totales y cupos por lado. Se pueden editar, marcar niños y pegar una lista larga de una vez.
- Página pública de confirmación (`/rsvp/<token>`): cada familia confirma y elige menú sin crearse cuenta. Con fecha límite, historial de respuestas y aviso cuando una familia cambia lo que había respondido.
- Tareas por etapa con responsable (cada uno de los novios, la planner o sin asignar). La boda arranca sin tareas y con 26 sugerencias por etapa, cada una con su rango de fechas real ("Entre el 13 feb y el 13 may 2027"): se agregan con un toque o se descartan (y se recuperan).
- Inicio: primeros pasos, cuenta regresiva, comprometido, pagado y por pagar contra el presupuesto, próximos pagos y lo que viene.
- Vencimientos en el calendario del teléfono o de Google: un link privado por persona.
- Apariencia clara, oscura o como el sistema (Ajustes › Apariencia), guardada en cada dispositivo.
- En el teléfono, 4 pestañas (Inicio, Proveedores, Invitados, Tareas) y Ajustes desde el engranaje del Inicio. En escritorio (1024 px o más), barra lateral.
- Cambios en tiempo real entre los tres, sin pisar lo que guardó otro, e historial de quién cambió qué (tabla `activity_log`).

Mesas, cronograma y música tienen la base de datos lista y la pantalla pendiente: no aparecen en la navegación hasta que estén hechas.

## Puesta en marcha

### 1. Dependencias

Node 22.18 o más nuevo (recomendado: 24). Expo 58 pide al menos 22.13, y `npm test` necesita 22.18 para correr TypeScript sin compilar.

```bash
nvm use 24   # si usás nvm
npm install
```

### 2. Supabase en la nube

1. Creá un proyecto en [supabase.com](https://supabase.com). La región más cercana a Uruguay es São Paulo.
2. Subí el esquema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push
   ```
3. **Authentication → Emails → Templates**: en "Magic link" y en "Confirm signup" pegá el contenido de `supabase/templates/codigo.html`. Tiene que incluir `{{ .Token }}`: así llega un código en vez de un link.
4. **Authentication → Emails → SMTP**: configurá un SMTP propio (por ejemplo Resend). Sin eso, Supabase solo manda mails a los miembros del equipo del proyecto y con un límite muy bajo por hora, así que los códigos no les llegarían a tu pareja ni a la planner.
5. **Authentication → URL Configuration**: Site URL = la URL de Vercel. En **Redirect URLs** agregá `https://<tu-web>/**` y `http://localhost:8081/**` (el login temporal por link vuelve a `/login`).
6. Copiá `.env.example` a `.env` y completá la URL y la *publishable key* (Project Settings → API).

### 3. Edge Functions (tipo de cambio y calendario)

```bash
npx supabase functions deploy fetch-exchange-rate calendar
npx supabase secrets set CRON_SECRET=<un-valor-largo-al-azar>
```

En **SQL Editor**, cargá dos secretos en Vault para que pg_cron pueda llamar a la función (la migración ya programó el cron cada 3 horas, de lunes a viernes):

```sql
select vault.create_secret('https://<ref-del-proyecto>.supabase.co', 'project_url');
select vault.create_secret('<el mismo valor de CRON_SECRET>', 'cron_secret');
```

Para tener la cotización desde ya, sin esperar al cron:

```bash
curl -X POST https://<ref-del-proyecto>.supabase.co/functions/v1/fetch-exchange-rate -H "x-cron-secret: <CRON_SECRET>"
```

Las dos funciones tienen `verify_jwt` apagado (`supabase/config.jsonc`): `fetch-exchange-rate` se protege con `CRON_SECRET` y `calendar` con el token de cada persona.

### 4. Correr la app

```bash
npm start      # y después: w (web), i (iOS) o a (Android)
```

No usa módulos nativos fuera de los que trae Expo Go (`expo-document-picker` y `expo-file-system`, para adjuntar presupuestos, vienen incluidos), así que para empezar no hace falta un dev build.

### Alternativa: Supabase local (necesita Docker)

```bash
npm run db:start   # levanta Postgres, Auth y Studio; imprime la URL y la key para el .env
npm run db:reset   # aplica supabase/migrations desde cero
npm run db:types   # genera src/lib/database.generated.ts desde la base real
```

Los mails locales (con el código) se ven en Mailpit: http://127.0.0.1:54324

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm start` | Servidor de desarrollo de Expo |
| `npm run build:web` | Exporta la web a `dist/` |
| `npm run typecheck` | TypeScript sin emitir |
| `npm run lint` | ESLint con la config de Expo |
| `npm test` | Tests unitarios con `node:test`: montos, IVA, saldos, totales por moneda, rangos de etapas, comparación de presupuestos y la lógica de las Edge Functions |
| `npm run test:e2e` | Arma el build web de prueba y corre los flujos de punta a punta con Playwright (ver abajo) |
| `npm run qa:screenshots` | Capturas de cada pantalla a 390 y 1280 px, en claro y oscuro, en `qa/screenshots/` |
| `npm run db:push` | Sube las migraciones al proyecto linkeado |
| `npm run db:types` | Genera los tipos desde la base local |
| `npm run db:test` | Prueba esquema y permisos contra un Postgres en memoria (sin Docker) |

## Tests de punta a punta

`npm run test:e2e` arma el build web (`dist-e2e`, con Supabase apuntando a `http://localhost:4173/supabase`) y lo recorre con Playwright en el Chrome de la compu. Supabase está simulado por intercepción de red, pero no con datos inventados: es la base real (todas las migraciones, triggers, vistas y RLS) en PGlite, con la parte de la API que usa la app (`e2e/support/backend.ts`). Cada test arranca con una base nueva y falla si aparece un error en la consola.

Flujos: proveedores con seña, pagos desde el Inicio, registrar/agendar/marcar pagado (con la base demorada, para probar que la pantalla no espera), rubros y "Qué falta", invitados por lado, tareas y sus sugerencias, Ajustes, la confirmación pública, monedas (vista separada y convertida, el equivalente, el tipo de cambio en "Avanzado"), comparar presupuestos y elegir uno, el formulario de presupuesto (por persona, qué incluye y el adjunto) y la navegación a 390 y a 1280 px. El Supabase simulado también entiende `upsert` y Storage (subir, firmar y borrar, con las políticas reales del bucket). En CI hace falta instalar Chrome: `npx playwright install chrome`.

## Estructura

```
src/
  app/                 Rutas (expo-router)
    _layout.tsx        Providers y guardas: login → bienvenida → app
    login.tsx          Login por código
    bienvenida.tsx     Crear boda o sumarse por invitación
    (app)/_layout.tsx  Stack de la app; en escritorio, con la barra lateral
    (app)/(tabs)/      Pestañas: inicio, proveedores (+ comparar), invitados, tareas
    (app)/ajustes/     Ajustes: datos de la boda, equipo, calendario
    (app)/mas/         Redirecciones de los links viejos de "Más"
    rsvp/[token].tsx   Confirmación pública para invitados
  features/            Hooks de datos por módulo (TanStack Query + Supabase)
  lib/                 Cliente de Supabase, tipos, dinero, fechas, etiquetas
  providers/           Sesión y boda actual (+ tiempo real)
  ui/                  Tema y componentes base (DateField nativo y DateField.web)
e2e/                   Flujos de punta a punta (Playwright) y el Supabase simulado (e2e/support)
qa/screenshots/        Capturas para revisar a ojo (npm run qa:screenshots)
supabase/
  migrations/          Esquema, RLS, vistas, funciones y el cron del tipo de cambio
  functions/           Edge Functions: fetch-exchange-rate y calendar (+ _shared)
  tests/               Pruebas de esquema y permisos (npm run db:test)
  templates/           Mail con el código de acceso
docs/                  Arquitectura y roadmap
```

## Publicar

- **Web:** importá el repo en Vercel. `vercel.json` ya define el build y las redirecciones de la SPA. Cargá las variables `EXPO_PUBLIC_*` en Vercel.
- **App:** `npx eas-cli@latest build`. Para TestFlight hace falta una cuenta de Apple Developer; para Play Store, una de Google Play Console.

Antes de publicar, cambiá `ios.bundleIdentifier` y `android.package` en `app.json` (ahora dicen `uy.wedora.app`) si querés otro, y los íconos de `assets/images`.
