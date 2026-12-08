import { formatShortDate, localDate } from './dates';
import type {
  Assignee,
  CategoryNeed,
  CategoryStatus,
  Menu,
  PaymentKind,
  Side,
  Guest,
  TaskStage,
  Vendor,
  VendorBalance,
  VendorStage,
  VendorStatus,
  VatMode,
  Wedding,
} from './database.types';

/** Etapas, en orden. Las fechas reales de cada una salen de la fecha de la boda (src/lib/stages.ts). */
export const TASK_STAGES: { value: TaskStage; label: string }[] = [
  { value: '12m', label: 'Más de 9 meses antes' },
  { value: '9m', label: '9 a 6 meses antes' },
  { value: '6m', label: '6 a 3 meses antes' },
  { value: '3m', label: '3 a 1 mes antes' },
  { value: '1m', label: 'El último mes' },
  { value: '1w', label: 'La última semana' },
];

/** Responsables de una tarea. '' = sin asignar (en la base, null). */
export function assigneeOptions(w: Pick<Wedding, 'partner_a_name' | 'partner_b_name'> | null) {
  return [
    { value: 'a' as Assignee | '', label: w?.partner_a_name || 'Novio/a 1' },
    { value: 'b' as Assignee | '', label: w?.partner_b_name || 'Novio/a 2' },
    { value: 'planner' as Assignee | '', label: 'Planner' },
    { value: '' as Assignee | '', label: 'Sin asignar' },
  ];
}

/** "De parte de": siempre con los nombres de la boda, nunca "a" o "b". */
export function sideOptions(w: Pick<Wedding, 'partner_a_name' | 'partner_b_name'> | null) {
  return [
    { value: 'a' as Side, label: w?.partner_a_name || 'Novio/a 1' },
    { value: 'b' as Side, label: w?.partner_b_name || 'Novio/a 2' },
    { value: 'both' as Side, label: 'Ambos' },
  ];
}

/** Respuestas a "¿Lo contrataron?" en el formulario de proveedor. */
export const VENDOR_STAGES: { value: VendorStage; label: string }[] = [
  { value: 'quoting', label: 'Todavía no' },
  { value: 'hired', label: 'Sí' },
  { value: 'discarded', label: 'Descartado' },
];

/** Un solo estado por proveedor; sale de la etapa + los pagos (vista vendor_balances). Lo que resta va aparte. */
export const VENDOR_STATUS: Record<VendorStatus, { label: string; tone: 'neutral' | 'good' | 'warn' | 'muted' }> = {
  quoting: { label: 'Cotizando', tone: 'neutral' },
  hired: { label: 'Reservado', tone: 'good' },
  paid: { label: 'Pagado', tone: 'good' },
  discarded: { label: 'Descartado', tone: 'muted' },
};

/** Estado a mostrar. Un gasto propio no se "reserva": solo se marca cuando está pagado. */
export function vendorStatus(v: Pick<Vendor, 'kind'> & { balance: Pick<VendorBalance, 'status'> | null }) {
  const status = v.balance?.status ?? 'quoting';
  return v.kind === 'own' && status !== 'paid' ? null : VENDOR_STATUS[status];
}

export const CATEGORY_NEEDS: { value: CategoryNeed; label: string }[] = [
  { value: 'needed', label: 'Hace falta' },
  { value: 'optional', label: 'Opcional' },
  { value: 'not_needed', label: 'No hace falta' },
];

export type CategoryState = 'missing' | 'quoting' | 'resolved' | 'not_needed' | 'optional';

/** Estado de un rubro para mostrar: Falta, Cotizando, Resuelto o No hace falta. */
export function categoryState(c: Pick<CategoryStatus, 'need' | 'resolved' | 'quoting_count'>): CategoryState {
  if (c.need === 'not_needed') return 'not_needed';
  if (c.resolved) return 'resolved';
  if (c.quoting_count > 0) return 'quoting';
  return c.need === 'needed' ? 'missing' : 'optional';
}

export const CATEGORY_STATE: Record<CategoryState, { label: string; tone: 'neutral' | 'good' | 'warn' | 'muted' | 'accent' }> = {
  missing: { label: 'Falta', tone: 'accent' },
  quoting: { label: 'Cotizando', tone: 'warn' },
  resolved: { label: 'Resuelto', tone: 'good' },
  not_needed: { label: 'No hace falta', tone: 'muted' },
  optional: { label: 'Opcional', tone: 'neutral' },
};

/** "¿Incluye IVA?" en el formulario de proveedor. */
export const VAT_MODES: { value: VatMode; label: string }[] = [
  { value: 'included', label: 'Sí, ya incluido' },
  { value: 'plus', label: 'No, hay que sumarlo' },
  { value: 'none', label: 'No corresponde (no cobra IVA)' },
];

export const PAYMENT_KINDS: { value: PaymentKind; label: string }[] = [
  { value: 'deposit', label: 'Seña' },
  { value: 'installment', label: 'Cuota' },
  { value: 'balance', label: 'Saldo final' },
];

export const MENUS: { value: Menu; label: string }[] = [
  { value: 'standard', label: 'Común' },
  { value: 'vegetarian', label: 'Vegetariano' },
  { value: 'vegan', label: 'Vegano' },
  { value: 'celiac', label: 'Celíaco' },
  { value: 'kids', label: 'Infantil' },
  { value: 'other', label: 'Otro' },
];

export const label = <T extends string>(list: { value: T; label: string }[], value: T) =>
  list.find((o) => o.value === value)?.label ?? value;

/** De dónde salió la asistencia: "Confirmó por link el 3 may" o "Lo cargó Ceci el 3 may". */
export function attendanceSource(
  g: Pick<Guest, 'attending' | 'attending_source' | 'attending_updated_at' | 'attending_updated_by'>,
  memberNames: Map<string, string>,
): string | null {
  if (g.attending == null || !g.attending_source) return null;
  const day = formatShortDate(localDate(g.attending_updated_at));
  const when = day ? ` el ${day}` : '';
  if (g.attending_source === 'guest') return `${g.attending ? 'Confirmó' : 'Respondió'} por link${when}`;
  const who = g.attending_updated_by ? memberNames.get(g.attending_updated_by) : undefined;
  return `Lo cargó ${who ?? 'el equipo'}${when}`;
}
