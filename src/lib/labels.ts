import type {
  Assignee,
  Menu,
  PaymentKind,
  Side,
  TaskStage,
  VendorStage,
  VendorStatus,
  Wedding,
} from './database.types';

export const TASK_STAGES: { value: TaskStage; label: string }[] = [
  { value: '12m', label: '12 meses o más' },
  { value: '9m', label: '9 a 6 meses' },
  { value: '6m', label: '6 a 3 meses' },
  { value: '3m', label: '3 a 1 mes' },
  { value: '1m', label: 'Último mes' },
  { value: '1w', label: 'Última semana' },
];

export function assigneeOptions(w: Pick<Wedding, 'partner_a_name' | 'partner_b_name'> | null) {
  return [
    { value: 'couple' as Assignee, label: 'Los novios' },
    { value: 'a' as Assignee, label: w?.partner_a_name || 'Novio/a 1' },
    { value: 'b' as Assignee, label: w?.partner_b_name || 'Novio/a 2' },
    { value: 'planner' as Assignee, label: 'Planner' },
    { value: 'all' as Assignee, label: 'Los tres' },
  ];
}

export function sideOptions(w: Pick<Wedding, 'partner_a_name' | 'partner_b_name'> | null) {
  return [
    { value: 'both' as Side, label: 'Ambos' },
    { value: 'a' as Side, label: w?.partner_a_name || 'Novio/a 1' },
    { value: 'b' as Side, label: w?.partner_b_name || 'Novio/a 2' },
  ];
}

export const VENDOR_STAGES: { value: VendorStage; label: string }[] = [
  { value: 'quoting', label: 'Cotizando' },
  { value: 'hired', label: 'Contratado' },
  { value: 'discarded', label: 'Descartado' },
];

/** Estado que se muestra: sale de la etapa + los pagos (vista vendor_balances). */
export const VENDOR_STATUS: Record<VendorStatus, { label: string; tone: 'neutral' | 'good' | 'warn' | 'muted' }> = {
  quoting: { label: 'Cotizando', tone: 'neutral' },
  hired: { label: 'Contratado, sin seña', tone: 'warn' },
  deposit_paid: { label: 'Señado', tone: 'good' },
  paid: { label: 'Pagado', tone: 'good' },
  discarded: { label: 'Descartado', tone: 'muted' },
};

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
