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

- [ ] Selector de fecha nativo (hoy se escribe AAAA-MM-DD)
- [ ] Editar una invitación y sus personas; marcar niños; pegar una lista larga de una vez
- [ ] Subir contrato y comprobantes de pago (expo-document-picker → bucket `wedding-files`)
- [ ] Recordatorios de pagos y tareas: Edge Function diaria (pg_cron) + notificaciones push de Expo
- [ ] Presupuesto por rubro (`categories.budget_estimate`) contra lo comprometido
- [ ] Pantalla de historial ("Ceci marcó pagada la seña del DJ")

## Fase 3: mesas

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
- [ ] Correr `npm run db:test` en CI (hoy se corre a mano)
- [ ] Límite de intentos en la página de confirmación
- [ ] Reporte de errores (Sentry) antes de publicar
