# Roadmap

Ordenado por cuándo lo van a necesitar: pagos y proveedores vencen primero; las mesas se cierran el último mes.

## Fase 1: base (hecho)

- [x] Login por código, crear boda, invitar a la pareja y a la planner
- [x] Proveedores por rubro, plan de pagos, saldos y estado calculado
- [x] Qué falta contratar
- [x] Invitados por familia, asistencia por persona, link de confirmación y página pública
- [x] Checklist por etapas con responsable
- [x] Resumen con presupuesto, pagos y tareas
- [x] Tiempo real e historial de cambios

## Fase 2: completar lo de todos los días

- [x] Selector de fecha nativo (y `<input type="date">` en web); la fecha puede quedar vacía
- [x] Editar una invitación y sus personas; marcar niños; pegar una lista larga de una vez
- [x] Presupuesto por rubro (`categories.budget_estimate`) contra lo comprometido
- [x] Rubros propios: agregar, renombrar, ordenar, marcar si hacen falta; "Qué falta" con tres salidas (proveedor, lo resolvemos nosotros, no lo necesitamos)
- [x] Un solo estado por proveedor (Cotizando, Reservado, Pagado, Descartado) y "Resta" aparte
- [x] Primeros pasos en el Resumen
- [x] Tipo de cambio automático (BROU, con BCU de respaldo) y tipo de cambio guardado en cada pago
- [x] IVA en los precios (22% o 10%): todo se suma con IVA; botones de 30%, 50% y saldo restante en los pagos
- [x] Confirmación de invitados sin datos erróneos: versión, validación en la base, fecha límite, historial, aviso de cambios y límite de envíos
- [x] Edición simultánea: nadie pisa lo que guardó otro
- [x] Invitados de cada lado: filtros, totales, cupos y "Cargado por"
- [x] Vencimientos en el calendario del teléfono o de Google (feed ICS por miembro)
- [x] Apariencia clara, oscura o como el sistema, por dispositivo
- [x] Monedas sin conversión forzada: totales por moneda, equivalente a pedido y vista "En dólares / En pesos"
- [x] Tareas con sugerencias por etapa y rangos de fechas reales (la boda arranca sin tareas)
- [x] Presupuestos: precio por persona, qué incluye, estrellas, validez, adjunto y "Comparar"
- [x] Navegación: 4 pestañas y Ajustes en el teléfono; barra lateral en escritorio
- [ ] Subir contrato y comprobantes de pago (los adjuntos de presupuestos ya usan expo-document-picker → bucket `wedding-files`)
- [ ] Notificaciones push de pagos y tareas que vencen (el calendario ya avisa, pero solo si se suscriben)
- [ ] Pantalla de historial ("Ceci marcó pagada la seña del DJ")

## Fase 3: mesas

Mesas, cronograma y música no aparecen en la navegación hasta que estén hechas: cuando lo estén, van en Ajustes (o como pestaña, si se usan todos los días).

- [ ] Subir la imagen del plano del salón
- [ ] Crear mesas y arrastrarlas sobre el plano (gesture-handler + reanimated; guardar x, y de 0 a 1)
- [ ] Asignar invitados a mesas, con capacidad y aviso si se pasa
- [ ] Reglas juntos / separados y sugerencia automática respetando familias
- [ ] Exportar la lista por mesa para el salón y los menús especiales para el catering

## Fase 4: el día de la boda

- [ ] Cronograma con "ahora" y "sigue"
- [ ] Música por momento y lista de las que no pasar
- [ ] "Buscá tu mesa": página pública con QR en la entrada
- [ ] Teléfonos de proveedores y quién paga qué, a un toque

## Técnico

- [ ] Generar los tipos desde la base (`npm run db:types`) y usarlos en vez de `src/lib/database.types.ts`
- [ ] Correr `npm test`, `npm run db:test` y `npm run test:e2e` en CI (hoy se corren a mano)
- [x] Tests de punta a punta en web (Playwright) y capturas para revisión visual
- [ ] Probar en iOS y Android con Maestro o Detox (los de punta a punta son solo web)
- [x] Límite de intentos en la página de confirmación (20 envíos por link por hora)
- [ ] Reporte de errores (Sentry) antes de publicar
- [ ] Probar las Edge Functions completas con Deno (`supabase functions serve`, necesita Docker). Hoy `npm test` prueba su lógica (lectura de la cotización y armado del ICS) y `db:test` el feed en SQL
- [ ] Fijar la versión de Node del proyecto (Expo 58 pide 22.13 o más; `npm test` necesita 22.18 o más)
- [ ] TEMPORAL: login por link del mail en web, porque sin SMTP propio no se puede cambiar la plantilla y llega un link en vez del código. Cuando haya SMTP propio y la plantilla con el código (`supabase/templates/codigo.html`), sacar lo marcado `TEMPORAL` en `src/lib/supabase.ts` (`detectSessionInUrl` vuelve a `false`), `src/app/login.tsx` y `src/providers/AuthProvider.tsx`
