import type { Currency, Payment, Vendor } from './database.types';
import { convert } from './fx.ts';

const cents = (n: number | string) => Math.round(Number(n) * 100);

/** Un monto por moneda. Solo están las monedas que tienen algo. */
export type ByCurrency = Partial<Record<Currency, number>>;
export type MoneyTotals<T> = { committed: T; paid: T; pending: T };

type TotalsVendor = Pick<Vendor, 'id' | 'stage' | 'currency' | 'total_amount'>;
type TotalsPayment = Pick<Payment, 'vendor_id' | 'amount' | 'paid_at' | 'fx_rate'>;

/** Lo pagado de cada proveedor y lo que resta (con el total con IVA; sin precio, resta 0). */
function vendorAmounts(v: TotalsVendor, payments: TotalsPayment[]) {
  const paid = payments.filter((p) => p.vendor_id === v.id && p.paid_at);
  const paidCents = paid.reduce((acc, p) => acc + cents(p.amount), 0);
  const remainingCents = v.total_amount == null ? 0 : Math.max(cents(v.total_amount) - paidCents, 0);
  return { paid, paidCents, remainingCents };
}

/**
 * Comprometido, pagado y por pagar de lo contratado (proveedores y gastos propios), separado por moneda:
 * cada proveedor en la suya, sin convertir nada.
 */
export function totalsByCurrency(vendors: TotalsVendor[], payments: TotalsPayment[]): MoneyTotals<ByCurrency> {
  const acc: Record<Currency, { paid: number; pending: number }> = { USD: { paid: 0, pending: 0 }, UYU: { paid: 0, pending: 0 } };
  for (const v of vendors) {
    if (v.stage !== 'hired') continue;
    const { paidCents, remainingCents } = vendorAmounts(v, payments);
    acc[v.currency].paid += paidCents;
    acc[v.currency].pending += remainingCents;
  }
  const result: MoneyTotals<ByCurrency> = { committed: {}, paid: {}, pending: {} };
  for (const c of ['USD', 'UYU'] as const) {
    const { paid, pending } = acc[c];
    if (paid + pending === 0) continue;
    result.committed[c] = (paid + pending) / 100;
    result.paid[c] = paid / 100;
    result.pending[c] = pending / 100;
  }
  return result;
}

/** Las monedas en las que hay algo comprometido, primero la del presupuesto. */
export function currenciesOf(totals: MoneyTotals<ByCurrency>, first: Currency): Currency[] {
  return (Object.keys(totals.committed) as Currency[]).sort((a, b) => (a === first ? -1 : b === first ? 1 : 0));
}

/**
 * Todo en una sola moneda. Lo ya pagado se convierte con el tipo de cambio de cada pago (fx_rate: lo que de
 * verdad pagaron); lo pendiente, con el de hoy. null si hace falta un tipo de cambio y no hay.
 */
export function convertedTotals(
  vendors: TotalsVendor[],
  payments: TotalsPayment[],
  to: Currency,
  todayRate: number | null,
): MoneyTotals<number> | null {
  let paid = 0;
  let pending = 0;
  for (const v of vendors) {
    if (v.stage !== 'hired') continue;
    const amounts = vendorAmounts(v, payments);
    for (const p of amounts.paid) {
      const value = convert(Number(p.amount), v.currency, to, p.fx_rate ?? todayRate);
      if (value == null) return null;
      paid += cents(value);
    }
    if (amounts.remainingCents) {
      const value = convert(amounts.remainingCents / 100, v.currency, to, todayRate);
      if (value == null) return null;
      pending += cents(value);
    }
  }
  return { committed: (paid + pending) / 100, paid: paid / 100, pending: pending / 100 };
}

/** ¿Hay que convertir algo para llevarlo a esta moneda? */
export function needsConversion(totals: MoneyTotals<ByCurrency>, to: Currency): boolean {
  return Object.keys(totals.committed).some((c) => c !== to);
}
