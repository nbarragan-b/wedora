import type { Assignee, Task, TaskStage } from './database.types';

/**
 * Tareas sugeridas por etapa. La boda arranca sin tareas: cada sugerencia se agrega (y queda con su
 * `suggestion_key`) o se descarta (tabla dismissed_suggestions). La `key` no cambia nunca: es lo que
 * guarda la base. Las de la migración 20261208220000_task_suggestions.sql tienen que coincidir con estas.
 */
export type TaskSuggestion = { key: string; title: string; stage: TaskStage; assignee: Assignee | null };

export const TASK_SUGGESTIONS: TaskSuggestion[] = [
  { key: 'set-date', title: 'Fijar la fecha', stage: '12m', assignee: null },
  { key: 'total-budget', title: 'Definir el presupuesto total', stage: '12m', assignee: null },
  { key: 'guest-list-draft', title: 'Armar la lista preliminar de invitados', stage: '12m', assignee: null },
  { key: 'book-venue', title: 'Reservar el salón', stage: '12m', assignee: null },
  { key: 'venue-questions', title: 'Preguntar al salón qué incluye y si permite bebida propia', stage: '12m', assignee: 'planner' },
  { key: 'hire-catering', title: 'Elegir y contratar el catering', stage: '12m', assignee: 'planner' },
  { key: 'civil-registry', title: 'Reservar fecha en el Registro Civil y ver requisitos', stage: '9m', assignee: null },
  { key: 'hire-photo-video', title: 'Contratar foto y video', stage: '9m', assignee: null },
  { key: 'hire-dj', title: 'Contratar DJ, sonido e iluminación', stage: '9m', assignee: 'planner' },
  { key: 'decor-flowers', title: 'Definir ambientación y flores', stage: '9m', assignee: 'planner' },
  { key: 'save-the-date', title: 'Mandar el save the date', stage: '9m', assignee: null },
  { key: 'outfits', title: 'Elegir el vestuario', stage: '6m', assignee: null },
  { key: 'cake-sweets', title: 'Elegir torta y mesa dulce', stage: '6m', assignee: null },
  { key: 'rings', title: 'Encargar las alianzas', stage: '6m', assignee: null },
  { key: 'hair-makeup', title: 'Contratar peinado y maquillaje', stage: '6m', assignee: null },
  { key: 'gift-registry', title: 'Armar lista de regalos o cuenta para regalos', stage: '6m', assignee: null },
  { key: 'send-invitations', title: 'Mandar invitaciones y links de confirmación', stage: '3m', assignee: null },
  { key: 'key-songs', title: 'Elegir las canciones de los momentos clave', stage: '3m', assignee: null },
  { key: 'final-tasting', title: 'Degustación final y menú definitivo', stage: '3m', assignee: null },
  { key: 'floor-plan', title: 'Cargar el plano del salón', stage: '3m', assignee: 'planner' },
  { key: 'close-rsvps', title: 'Cerrar confirmados y menús especiales', stage: '1m', assignee: null },
  { key: 'seating-plan', title: 'Armar la distribución de mesas', stage: '1m', assignee: null },
  { key: 'timeline-to-vendors', title: 'Pasar el cronograma del día a los proveedores', stage: '1m', assignee: 'planner' },
  { key: 'pay-balances', title: 'Pagar saldos a proveedores', stage: '1w', assignee: null },
  { key: 'final-meeting', title: 'Reunión final con la planner y los proveedores', stage: '1w', assignee: null },
  { key: 'payment-envelopes', title: 'Preparar sobres de pago y kit de emergencia', stage: '1w', assignee: 'planner' },
];

/**
 * Las sugerencias que siguen abiertas: ni agregadas (alguna tarea tiene su key, aunque esté hecha) ni descartadas.
 * También las descartadas, para poder recuperarlas.
 */
export function openSuggestions(tasks: Pick<Task, 'suggestion_key'>[], dismissed: string[]) {
  const added = new Set(tasks.map((t) => t.suggestion_key).filter(Boolean));
  const gone = new Set(dismissed);
  return {
    open: TASK_SUGGESTIONS.filter((s) => !added.has(s.key) && !gone.has(s.key)),
    dismissed: TASK_SUGGESTIONS.filter((s) => !added.has(s.key) && gone.has(s.key)),
  };
}
