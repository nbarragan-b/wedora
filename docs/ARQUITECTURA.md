# Arquitectura

## Decisiones

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Cliente | Una sola app Expo (expo-router) para iOS, Android y web | Un código; la planner usa la web y ustedes el teléfono |
| Backend | Supabase | Postgres con permisos por fila, login, tiempo real y archivos sin servidor propio |
| Login | Código de 6 dígitos por mail | Igual en web y app, sin pelear con deep links. Temporal: en web también entra con el link del mail mientras no haya SMTP propio (ver ROADMAP) |
| Datos en el cliente | TanStack Query, caché guardada 7 días | El día de la boda, cronograma y mesas tienen que abrir sin señal |
| Sincronización | Supabase Realtime → invalidar queries | Lo que carga uno le aparece a los otros dos |
| Web | SPA exportada a Vercel | Sin servidor; `vercel.json` redirige todo a `index.html` |
| UI | Componentes propios en `src/ui` con `StyleSheet` | Sin dependencias de UI todavía; se puede cambiar después |
| Apariencia | `ThemePreferenceProvider`: como el sistema, clara u oscura, guardada en AsyncStorage | Cada uno elige en su dispositivo. Los colores, la navegación y la barra de estado usan el esquema efectivo (`useScheme()`), nunca `useColorScheme()` directo. En iOS y Android también se aplica `Appearance.setColorScheme`. La página pública de confirmación sigue el sistema del invitado |
| Reglas de negocio | En la base (vistas, triggers y funciones), con pruebas | La app, la web y la página pública ven los mismos números y las mismas validaciones |
| Tareas programadas | Edge Functions + pg_cron | Sin servidor propio: la base llama a la función cada tanto |

## Modelo de datos

Todo cuelga de `weddings`. Cada tabla tiene `wedding_id`, salvo `exchange_rates` (la cotización es la misma para todas las bodas).

```
weddings (moneda, tipo de cambio auto/manual, fecha límite para confirmar, cupos por lado)
  ├─ members (user_id, role: couple | planner)
  │    └─ calendar_tokens (token privado del feed de calendario de cada miembro)
  ├─ invitations (email, role) → claim_invitations() al entrar
  ├─ categories (rubros; need = needed | optional | not_needed)
  │    └─ vendors (kind: vendor | own · stage: quoting | hired | discarded · precio total o por persona, IVA, total,
  │         │       moneda, estrellas, validez y seña requerida del presupuesto)
  │         ├─ payments (seña / cuota / saldo, vence, pagado el, fx_rate del día del pago)
  │         ├─ vendor_items (qué incluye y qué no el presupuesto)
  │         └─ vendor_files (el PDF o la foto del presupuesto, en <wedding_id>/presupuestos/…)
  ├─ households (invitación: side obligatorio, group_name libre, rsvp_token, created_by)
  │    ├─ guests (persona: asistencia y de dónde salió, menú, mesa)
  │    └─ rsvp_responses (una fila por cada envío del link)
  ├─ floor_plans (imagen del plano del salón)
  │    └─ seating_tables (x, y entre 0 y 1, capacidad, forma)
  ├─ seating_rules (juntos / separados entre dos invitados)
  ├─ tasks (etapa, responsable: a | b | planner | sin asignar, vence, hecha, suggestion_key si salió de una sugerencia)
  ├─ dismissed_suggestions (las sugerencias de tareas que descartaron)
  ├─ timeline_items (cronograma del día)
  ├─ songs (canciones por momento)
  └─ activity_log (historial, lo llena un trigger)

exchange_rates (fecha, fuente BROU | BCU, compra, venta, eBROU): la escribe la Edge Function
```

Vistas (todas con `security_invoker`, así respetan RLS):

- `vendor_balances`: total, pagado, resta, próximo vencimiento, **estado** y los montos ya convertidos a la moneda de la boda (`paid_converted`, `remaining_converted`).
- `category_status`: por rubro, cuántos contratados y cotizando, `resolved` (hay alguien contratado o un gasto propio), `missing` (hace falta y no está resuelto) y `committed` (lo contratado en la moneda de la boda).
- `guest_side_totals`: por lado, personas en la lista (sin los que avisaron que no vienen), confirmadas y que no vienen.

## Reglas de seguridad

- RLS en todas las tablas. La función `is_member(wedding_id)` es la base: solo los miembros de una boda la ven y la editan.
- Los permisos de tabla se dan en las migraciones (`20261208132547_api_grants.sql`): el proyecto en la nube no expone solas las tablas nuevas a la API. Las tablas nuevas toman los permisos de `authenticated` por defecto; `anon` no tiene acceso a ninguna tabla.
- Las referencias usan claves compuestas `(id, wedding_id)`: un pago no puede colgar de un proveedor de otra boda, ni un invitado sentarse en una mesa ajena, aunque alguien manipule el pedido.
- Crear una boda, invitar y sumarse pasan por funciones `security definer` (`create_wedding`, `invite_member`, `claim_invitations`). No se puede insertar en `members` directo.
- Las funciones que solo agrupan trabajo de un miembro (`add_households`, `save_household`, `set_vendor_items`, `wedding_usd_rate`) corren con los permisos de quien las llama: RLS decide igual que en un insert o update directo.
- El recálculo de los precios por persona (`reprice_per_person`) es `security definer` porque también lo dispara la confirmación pública; nadie lo puede llamar directo.
- Solo la pareja invita. Cualquier miembro edita los datos de trabajo. Solo quien creó la boda la puede borrar.
- La confirmación pública (`rsvp_get`, `rsvp_submit`) funciona sin cuenta, solo con el token de la invitación (32 caracteres al azar), y solo toca la asistencia, el menú y las notas de esa familia. Ver "Confirmación de invitados".
- `exchange_rates` la leen los miembros de cualquier boda; solo la escribe la Edge Function con la clave secreta.
- El token del calendario está en `calendar_tokens` y no en `members`, porque los miembros de una boda se ven entre sí (y `members` manda cambios por tiempo real). Nadie lee esa tabla: `my_calendar_token` devuelve el propio y `calendar_feed` solo lo puede llamar la Edge Function.
- Archivos en el bucket privado `wedding-files`, con ruta `<wedding_id>/...`; la política usa la misma regla de miembro.

Todo esto tiene pruebas en `supabase/tests/policies.test.mjs` (`npm run db:test`, Postgres en memoria con PGlite, sin Docker). La lógica de las Edge Functions, montos, IVA, saldos, totales por moneda, rangos de etapas y la comparación de presupuestos se prueba con `npm test` (`node:test`). Los flujos completos, con `npm run test:e2e` (Playwright contra el build web, con la misma base en PGlite detrás de una API simulada).

## Presupuestos y comparar

Cada proveedor es un presupuesto mientras está en "Cotizando".

- **Precio total o por persona** (`price_basis`). Por persona, `quoted_amount = unit_price × priced_guests`, con los invitados previstos (`weddings.expected_guests`) o los confirmados (`guests.attending`), según `guest_basis`. Lo calcula `compute_vendor_total`, y unos triggers lo recalculan cuando cambia esa cantidad: al editar los previstos, o cuando alguien confirma, avisa que no viene o se borra (también desde el link público). El recálculo no es un cambio de nadie: no toca `updated_at` (así no hace saltar el aviso de edición simultánea a quien está editando el proveedor; `set_updated_at` lo respeta con `app.keep_updated_at`) ni va al historial.
- **Qué incluye** (`vendor_items`): ítems con incluye / no incluye. El formulario guarda la lista entera con `set_vendor_items`, y solo si la tocaron. Hay sugerencias por rubro (`src/lib/quotes.ts`).
- **Estrellas, validez y seña requerida** en `vendors`. Si `quote_valid_until` ya pasó y sigue cotizando: "Presupuesto vencido".
- **Adjunto**: `expo-document-picker` → bucket `wedding-files` en `<wedding_id>/presupuestos/<vendor_id>/…` → fila en `vendor_files`. En el teléfono el archivo se lee con `expo-file-system` (`src/features/pickedFile.ts`); en web, el `File` del navegador. Se abre con un link firmado de una hora. Al borrar el proveedor se borran las filas (cascada) y los archivos.
- **Comparar** (`/proveedores/comparar?categoryId=`): con 2 o más cotizando en un rubro. Una columna por proveedor (en el teléfono, con scroll horizontal y la primera columna fija) y una fila por ítem que aparezca en alguno, alineado sin importar mayúsculas ni tildes: ✓, ✗ o "—" si no lo mencionó. "Más barato" compara el total con IVA; con monedas distintas, al cambio de hoy (y lo aclara). "Elegir este" lo pasa a contratado y pregunta si los demás pasan a "Descartado".

## Rubros y "qué falta"

Cada boda arma sus rubros: vienen 14 de ejemplo y se pueden agregar, renombrar, ordenar y borrar (solo si no tienen proveedores; la base lo impide). Cada rubro dice si hace falta (`need`). "Qué falta contratar" sale de la vista: rubros que hacen falta y no tienen a nadie contratado. Desde el Inicio, cada uno se resuelve con un proveedor, con un gasto propio (`vendors.kind = 'own'`, sin contacto pero con monto y pagos) o marcándolo como "No lo necesitamos".

## Estado de un proveedor

Un solo estado, que sale de la etapa y de los pagos; lo que resta se muestra aparte.

| Etapa (`stage`) | Pagos hechos | Estado mostrado |
| --- | --- | --- |
| quoting | — | Cotizando |
| hired | menos que el total (con o sin seña) | Reservado |
| hired | ≥ total | Pagado |
| discarded | — | Descartado |

En el formulario, la pregunta es "¿Lo contrataron?" (Todavía no / Sí / Descartado). Si se registra un pago ya pagado de un proveedor que estaba cotizando, un trigger lo pasa a contratado. Un gasto propio solo muestra "Pagado" cuando corresponde. La moneda de un proveedor no se puede cambiar si ya tiene pagos.

## Monedas, tipo de cambio e IVA

Cada proveedor tiene su moneda (USD o UYU) y sus pagos van en esa moneda. La boda tiene una moneda de presupuesto y elige el tipo de cambio:

- **Automático (por defecto):** la Edge Function `fetch-exchange-rate` consulta cada 3 horas, de lunes a viernes, la cotización del BROU en datosUruguay.com (compra, venta y eBROU si viene). Si falla, usa la del BCU; si fallan las dos, no guarda nada. Valida que esté entre 20 y 80 (la tabla también lo exige). La boda elige compra o venta, y ventanilla o eBROU. La app muestra "Datos de datosUruguay.com" (licencia CC BY 4.0).
- **Manual:** `weddings.usd_rate`, como antes. En automático también sirve de respaldo si todavía no hay cotización.

### IVA

Muchos proveedores cotizan sin IVA ("US$ 3.000 + IVA"). Cada proveedor guarda:

- `quoted_amount`: el precio tal como lo pasó.
- `vat_mode`: `included` (ya incluido), `plus` (hay que sumarlo) o `none` (no cobra IVA).
- `vat_rate`: 22 (tasa básica) o 10 (mínima: comida, hotelería). La base no acepta otra.

`total_amount` lo calcula un trigger (`compute_vendor_total`): con `plus`, `round(quoted_amount × (1 + vat_rate/100), 2)`; si no, `quoted_amount`. Así **todo lo que usa `total_amount` es siempre con IVA**: saldos y "resta" (`vendor_balances`), comprometido por rubro y en el Resumen, el presupuesto y el aviso de pagos de más. Los pagos son lo que efectivamente se paga, con IVA, y no cambian. Si una versión vieja de la app manda solo `total_amount`, el trigger lo toma como precio con IVA incluido. En la app, la vista previa del IVA y los botones de pago (30%, 50%, saldo restante) calculan en centavos enteros (`src/lib/money.ts`), con el mismo redondeo que Postgres. Al agregar el IVA, los proveedores que ya existían quedaron con `quoted_amount = total_amount` e IVA incluido: ningún total cambió.

### Cada cosa en su moneda

- **Montos individuales** (precio, cada pago, lo que resta, el estimado de un rubro): siempre en su moneda, sin un equivalente al lado.
- **Totales** (Inicio, Presupuesto, comprometido por rubro): una línea por moneda (`totalsByCurrency` en `src/lib/totals.ts`, desde las cachés de proveedores y pagos, así cambian al toque con cada pago).
- **Equivalente a pedido** (`Money` en `src/ui/Money.tsx`): "≈ $ 61.125 al dólar BROU de hoy (40,75)" en una burbuja (`TooltipProvider`, dibujada en la raíz para que nada la tape). En web, al pasar el mouse o con el foco del teclado; en el teléfono, al tocar el monto en el detalle, o al mantenerlo apretado en las listas (donde tocar la tarjeta abre el detalle). Se cierra a los 3 segundos o al tocar afuera. El lector de pantalla lee el equivalente junto con el monto.
- **Separado · En dólares · En pesos** (solo si hay más de una moneda): convertido, **lo pagado va con el `fx_rate` de cada pago y lo pendiente con el de hoy** (`convertedTotals`). La elección se guarda en el dispositivo (`src/ui/useMoneyView.ts`) y la comparten el Inicio y Presupuesto.
- **La barra del presupuesto** compara siempre en la moneda del presupuesto, con la misma regla, y aclara "aprox., al cambio de hoy" cuando convierte algo.
- El aviso de cotización vieja (más de 3 días) solo aparece cuando hay algo que convertir: vista convertida, barra o burbuja.

### Tipo de cambio en las cuentas

`wedding_usd_rate(boda, fecha)` devuelve el tipo de cambio que corresponde; en la app, `weddingFx` (`src/lib/fx.ts`) hace lo mismo con la última cotización. Al marcar un pago como pagado, un trigger guarda en `payments.fx_rate` el de ese día. No se muestra en la lista de pagos; en el formulario va plegado en "Avanzado", y solo si el proveedor cobra en otra moneda que la del presupuesto. La base también convierte (`vendor_balances.paid_converted` y `remaining_converted`, `category_status.committed`) con la misma regla; se usa para avisar si un rubro se pasa de su estimado. Si falta un tipo de cambio para convertir, el resultado es `null` y la app avisa en vez de sumar mal.

## Confirmación de invitados

- `rsvp_get` devuelve una versión (`households.updated_at`) y `rsvp_submit` la exige. Si otro de la familia respondió en el medio, se rechaza y la página recarga con lo que quedó guardado.
- La base valida que vengan todas las personas de la familia, cada una con viene o no viene, ids de esa familia, menú válido y notas de hasta 300 caracteres.
- Pasada `weddings.rsvp_deadline` (en hora de Uruguay), el link es solo de lectura. El equipo sigue editando desde la app.
- Cada persona guarda de dónde salió su asistencia (`attending_source`: por link o cargada por alguien del equipo, con quién y cuándo).
- Cada envío queda en `rsvp_responses`. Si una familia cambia algo que ya había respondido, `households.rsvp_changed_at` marca "Cambió su respuesta" hasta que alguien del equipo lo ve.
- Máximo 20 envíos por link por hora.

Los errores esperables traen un código en `hint` (`rsvp_version`, `rsvp_closed`, …) para que la página muestre el mensaje que corresponde.

## Edición simultánea

Los formularios guardan con `update … where updated_at = <el que se leyó>`. Si no se actualizó ninguna fila, otro lo cambió en el medio: la app no pisa nada, muestra "Otra persona cambió esto mientras lo editabas" y rearma el formulario con lo último guardado (`src/ui/useConflictReload.ts`). Mientras se edita, los cambios que llegan por tiempo real no borran lo escrito. `set_updated_at` hace que `updated_at` avance siempre, aunque dos cambios caigan en el mismo instante. Editar una invitación con sus personas va por `save_household`, que hace todo junto y solo borra a quienes se quitaron a propósito.

## Invitados de cada lado

"De parte de" (`households.side`) es obligatorio y no se deduce de quién carga: eso es `households.created_by` ("Cargado por …"). Los filtros y totales por lado usan solo `side`. Los cupos por lado son opcionales y solo avisan.

## Calendario

Cada miembro tiene un link privado: `webcal://<proyecto>.supabase.co/functions/v1/calendar?token=…`. La Edge Function `calendar` pide el feed a `calendar_feed` (SQL) y corta las líneas largas como pide el formato ICS. Trae la fecha de la boda, los pagos pendientes con fecha y las tareas pendientes con fecha límite, como eventos de día completo con un UID estable por registro. Lo pagado o hecho deja de aparecer. Con un token que no existe devuelve 404. El link se puede regenerar y el anterior deja de funcionar.

## Tareas y sugerencias

- La boda arranca sin tareas. Las 26 sugerencias viven en el código (`src/lib/taskSuggestions.ts`), cada una con una `key` que no cambia, etapa y responsable sugerido. Agregar una crea la tarea con su `suggestion_key` (única por boda: si dos la agregan a la vez, la segunda se ignora). Descartar guarda la key en `dismissed_suggestions`; se recupera desde "Ver descartadas".
- **Rangos por etapa** (`src/lib/stages.ts`), desde la fecha de la boda: hasta 9 meses antes (desde hoy), 9 a 6, 6 a 3, 3 a 1 mes, del último mes a la última semana, y la última semana. Se muestran como fechas reales. "Ahora" es la etapa que contiene a hoy; una etapa que ya terminó con tareas sin hacer o sugerencias sin resolver queda "Atrasada". Sin fecha de boda, la etapa se ve sin rango y un aviso lleva a Datos de la boda.
- Al agregar una sugerencia, la fecha límite es el fin del rango (o en 14 días si el rango ya pasó). En una tarea propia, la etapa se completa sola con la fecha límite y se puede cambiar.
- Bodas que ya existían (migración `20261208220000_task_suggestions.sql`): se borraron las tareas sembradas que nadie tocó (creadas junto con la boda, con un título de la lista, sin hacer, sin notas, sin fecha y sin cambios de nadie en el historial). Las demás quedaron, con su `suggestion_key` si el título coincide.

## Navegación

- **Teléfono** (menos de 1024 px): 4 pestañas (Inicio, Proveedores, Invitados, Tareas). Ajustes (datos de la boda, equipo, apariencia, calendario, cerrar sesión) se abre desde el engranaje del Inicio, como pantalla del Stack de `(app)` con flecha de volver. Mesas, cronograma y música no aparecen hasta que estén hechas.
- **Escritorio** (1024 px o más): barra lateral fija (`src/ui/Sidebar.tsx`) con la boda arriba, las cuatro secciones y, abajo, Ajustes y la cuenta. Sin barra de pestañas. El encabezado de cada pantalla (`AppHeader`) usa el mismo ancho máximo que el contenido, no de borde a borde.
- Los links viejos de "Más" (`/mas/boda`, …) redirigen a Ajustes con rutas propias en `(app)/mas/`. La opción `redirects` del plugin de expo-router no se aplicó en el build web estático (mostraba "Unmatched Route").
- Cada pestaña (salvo el Inicio) es un Stack con su header: título y acción principal ("Agregar…") siempre en el mismo lugar. El título no va dentro del contenido, así nada se corre al ir y volver.
- Los Stacks exportan `unstable_settings = { anchor: 'index' }` (en SDK 58 reemplaza a `initialRouteName`) y las navegaciones desde otra pestaña usan `router.push(href, { withAnchor: true })`: cualquier detalle tiene la lista de su pestaña debajo y la flecha de volver lleva ahí.
- Las pestañas tienen `popToTopOnBlur`: al tocar una pestaña se ve su pantalla inicial.
- El `_layout` raíz espera la sesión, la boda y la apariencia una sola vez (las tapa el splash). Después no vuelve a desmontar la navegación: recién entrado, mientras carga la boda, sigue en el login con "Entrando…".

## Datos en pantalla sin saltos

- Los detalles salen de la caché de la lista (proveedor, tarea, invitación): se dibujan al instante.
- Todos los pagos de la boda son una sola consulta: el detalle de cada proveedor, los próximos pagos y los totales del Inicio se actualizan juntos.
- Registrar, agendar, marcar pagado o borrar un pago actualiza la caché antes de que conteste la base (`src/features/vendors.ts`, con el saldo calculado igual que `vendor_balances` en `src/lib/balances.ts`); si falla, vuelve atrás. Lo mismo al marcar una tarea, al agregar o descartar una sugerencia, al elegir un presupuesto, al sacar un rubro de "Qué falta" y al editar o agregar invitaciones.
- Al guardar un formulario, la caché ya queda con lo guardado: se vuelve sin esperar a que se recargue la lista.
- Mientras cargan, tarjetas-esqueleto de la misma altura que las reales. Los filtros son en memoria.

## Mesas

Son dos problemas separados:

1. **Quién se sienta con quién.** No depende del salón: `guests.table_id`, capacidad por mesa y reglas juntos/separados.
2. **Dónde va cada mesa.** Se sube la imagen del plano que da el salón (`floor_plans`) y las mesas se ubican encima. La posición se guarda como `x, y` entre 0 y 1 relativos a la imagen, así sirve para cualquier salón y cualquier tamaño de pantalla.

## Tiempo real: un límite conocido

Supabase no filtra los eventos de borrado por columna. La app escucha altas y cambios de su boda; los borrados que hace otro se ven al volver a la pantalla o al refrescar.
