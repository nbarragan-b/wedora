# Wedora

App para organizar la boda entre la pareja y la wedding planner. Un solo código para iOS, Android y web.

- **App:** Expo SDK 58 + expo-router (rutas en `src/app`)
- **Backend:** Supabase (Postgres con RLS, login por código, tiempo real, archivos)
- **Datos en la app:** TanStack Query con caché guardada en el dispositivo
- **Web:** Vercel, como SPA (`vercel.json`)

La arquitectura y las decisiones están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). Lo que falta, en [docs/ROADMAP.md](docs/ROADMAP.md).

## Qué ya funciona

- Login sin contraseña: llega un código por mail (igual en web y teléfono).
- Crear la boda, o sumarse si te invitaron por mail (pareja o planner).
- Proveedores por rubro, con estado (cotizando, contratado, descartado), costo y moneda.
- Plan de pagos por proveedor: seña, cuotas y saldo, con vencimiento. "Señado", "pagado" y "resta" se calculan solos.
- "Qué falta contratar": rubros obligatorios sin proveedor contratado.
- Invitados por invitación (familia), con asistencia por persona y link de confirmación para mandar por WhatsApp.
- Página pública de confirmación (`/rsvp/<token>`): cada familia confirma y elige menú sin crearse cuenta.
- Checklist por etapas con responsable (los novios, cada uno, la planner o los tres). Viene con 26 tareas cargadas.
- Resumen: cuenta regresiva, comprometido contra presupuesto, por pagar, próximos pagos y próximas tareas.
- Cambios en tiempo real entre los tres e historial de quién cambió qué (tabla `activity_log`).

Mesas, cronograma y música tienen la base de datos lista y la pantalla pendiente.

## Puesta en marcha

### 1. Dependencias

```bash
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
5. **Authentication → URL Configuration**: Site URL = la URL de Vercel.
6. Copiá `.env.example` a `.env` y completá la URL y la *publishable key* (Project Settings → API).

### 3. Correr la app

```bash
npm start      # y después: w (web), i (iOS) o a (Android)
```

No usa módulos nativos fuera de los que trae Expo Go, así que para empezar no hace falta un dev build.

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
| `npm run db:push` | Sube las migraciones al proyecto linkeado |
| `npm run db:types` | Genera los tipos desde la base local |
| `npm run db:test` | Prueba esquema y permisos contra un Postgres en memoria (sin Docker) |

## Estructura

```
src/
  app/                 Rutas (expo-router)
    _layout.tsx        Providers y guardas: login → bienvenida → app
    login.tsx          Login por código
    bienvenida.tsx     Crear boda o sumarse por invitación
    (app)/             Pestañas: resumen, proveedores, invitados, tareas, más
    rsvp/[token].tsx   Confirmación pública para invitados
  features/            Hooks de datos por módulo (TanStack Query + Supabase)
  lib/                 Cliente de Supabase, tipos, dinero, fechas, etiquetas
  providers/           Sesión y boda actual (+ tiempo real)
  ui/                  Tema y componentes base
supabase/
  migrations/          Esquema, RLS, vistas y funciones
  templates/           Mail con el código de acceso
docs/                  Arquitectura y roadmap
```

## Publicar

- **Web:** importá el repo en Vercel. `vercel.json` ya define el build y las redirecciones de la SPA. Cargá las variables `EXPO_PUBLIC_*` en Vercel.
- **App:** `npx eas-cli@latest build`. Para TestFlight hace falta una cuenta de Apple Developer; para Play Store, una de Google Play Console.

Antes de publicar, cambiá `ios.bundleIdentifier` y `android.package` en `app.json` (ahora dicen `uy.wedora.app`) si querés otro, y los íconos de `assets/images`.
