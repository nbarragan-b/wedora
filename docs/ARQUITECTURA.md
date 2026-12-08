# Arquitectura

## Decisiones

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Cliente | Una sola app Expo (expo-router) para iOS, Android y web | Un código; la planner usa la web y ustedes el teléfono |
| Backend | Supabase | Postgres con permisos por fila, login, tiempo real y archivos sin servidor propio |
| Login | Código de 6 dígitos por mail | Igual en web y app, sin pelear con deep links |
| Datos en el cliente | TanStack Query, caché guardada 7 días | El día de la boda, cronograma y mesas tienen que abrir sin señal |
| Sincronización | Supabase Realtime → invalidar queries | Lo que carga uno le aparece a los otros dos |
| Web | SPA exportada a Vercel | Sin servidor; `vercel.json` redirige todo a `index.html` |
| UI | Componentes propios en `src/ui` con `StyleSheet` | Sin dependencias de UI todavía; se puede cambiar después |

## Modelo de datos

Todo cuelga de `weddings`. Cada tabla tiene `wedding_id`.

```
weddings ─┬─ members (user_id, role: couple | planner)
          ├─ invitations (email, role) → claim_invitations() al entrar
          ├─ categories (rubros; required = cuenta para "qué falta")
          │    └─ vendors (stage: quoting | hired | discarded, total, moneda)
          │         └─ payments (seña / cuota / saldo, vence, pagado el)
          ├─ households (invitación/familia, rsvp_token)
          │    └─ guests (persona: asistencia, menú, mesa)
          ├─ floor_plans (imagen del plano del salón)
          │    └─ seating_tables (x, y entre 0 y 1, capacidad, forma)
          ├─ seating_rules (juntos / separados entre dos invitados)
          ├─ tasks (etapa, responsable, vence, hecha)
          ├─ timeline_items (cronograma del día)
          ├─ songs (canciones por momento)
          └─ activity_log (historial, lo llena un trigger)
```

Vistas:

- `vendor_balances`: total, pagado, resta, próximo vencimiento y **estado calculado** de cada proveedor.
- `category_status`: por rubro, cuántos contratados y cuántos cotizando, y si falta (`missing`).

## Reglas de seguridad

- RLS en todas las tablas. La función `is_member(wedding_id)` es la base: solo los miembros de una boda la ven y la editan.
- Las referencias usan claves compuestas `(id, wedding_id)`: un pago no puede colgar de un proveedor de otra boda, ni un invitado sentarse en una mesa ajena, aunque alguien manipule el pedido.
- Crear una boda, invitar y sumarse pasan por funciones `security definer` (`create_wedding`, `invite_member`, `claim_invitations`). No se puede insertar en `members` directo.
- Solo la pareja invita. Cualquier miembro edita los datos de trabajo. Solo quien creó la boda la puede borrar.
- La confirmación pública (`rsvp_get`, `rsvp_submit`) funciona sin cuenta, solo con el token de la invitación (32 caracteres al azar), y solo toca la asistencia, el menú y las notas de esa familia.
- Archivos en el bucket privado `wedding-files`, con ruta `<wedding_id>/...`; la política usa la misma regla de miembro.

Todo esto tiene pruebas en `supabase/tests/policies.test.mjs` (`npm run db:test`): crear, invitar, permisos de un extraño, cruces entre bodas, RSVP anónimo, historial, archivos y borrado en cascada.

## Estado de un proveedor

No se marca a mano "señado" o "pagado": sale de los pagos cargados, así nunca se contradice.

| Etapa (`stage`) | Pagos hechos | Estado mostrado |
| --- | --- | --- |
| quoting | — | Cotizando |
| hired | ninguno | Contratado, sin seña |
| hired | algunos | Señado (resta = total − pagado) |
| hired | ≥ total | Pagado |
| discarded | — | Descartado |

## Monedas

Cada proveedor tiene su moneda (USD o UYU) y sus pagos van en esa moneda. La boda tiene una moneda de presupuesto y un tipo de cambio (`usd_rate`, pesos por dólar) que la app usa para sumar todo junto (`src/lib/money.ts`). Si falta el tipo de cambio, el resumen avisa en vez de sumar mal.

## Mesas

Son dos problemas separados:

1. **Quién se sienta con quién.** No depende del salón: `guests.table_id`, capacidad por mesa y reglas juntos/separados.
2. **Dónde va cada mesa.** Se sube la imagen del plano que da el salón (`floor_plans`) y las mesas se ubican encima. La posición se guarda como `x, y` entre 0 y 1 relativos a la imagen, así sirve para cualquier salón y cualquier tamaño de pantalla.

## Tiempo real: un límite conocido

Supabase no filtra los eventos de borrado por columna. La app escucha altas y cambios de su boda; los borrados que hace otro se ven al volver a la pantalla o al refrescar.
