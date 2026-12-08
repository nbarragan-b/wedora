import type { Currency, Payment, Vendor, VendorBalance, VendorStage } from './database.types';

const cents = (n: number | string) => Math.round(Number(n) * 100);

type BalanceVendor = Pick<Vendor, 'id' | 'wedding_id' | 'currency' | 'total_amount' | 'stage'>;
type BalancePayment = Pick<Payment, 'amount' | 'paid_at' | 'due_date'>;

/** La etapa después de un pago: si cotizaba y ya hay un pago pagado, está contratado (trigger hire_on_payment). */
export function stageWithPayments(stage: VendorStage, payments: Pick<Payment, 'paid_at'>[]): VendorStage {
  return stage === 'quoting' && payments.some((p) => p.paid_at) ? 'hired' : stage;
}

/**
 * Saldo y estado de un proveedor con sus pagos, igual que la vista vendor_balances. Sirve para que la
 * pantalla se actualice al toque al registrar un pago, antes de que conteste la base.
 * Los montos convertidos solo se recalculan si el proveedor cobra en la moneda de la boda; si no,
 * quedan los últimos que mandó la base hasta que se recargue (el tipo de cambio lo sabe la base).
 */
export function computeBalance(
  v: BalanceVendor,
  payments: BalancePayment[],
  weddingCurrency: Currency,
  previous: VendorBalance | null,
): VendorBalance {
  const paidCents = payments.filter((p) => p.paid_at).reduce((acc, p) => acc + cents(p.amount), 0);
  const unpaid = payments.filter((p) => !p.paid_at);
  const total = v.total_amount == null ? null : Number(v.total_amount);
  const paid = paidCents / 100;
  const remaining = total == null ? null : Math.max(cents(total) - paidCents, 0) / 100;
  const dues = unpaid.map((p) => p.due_date).filter((d): d is string => !!d).sort();
  const status =
    v.stage === 'discarded'
      ? 'discarded'
      : v.stage === 'quoting'
        ? 'quoting'
        : total != null && total > 0 && paidCents >= cents(total)
          ? 'paid'
          : 'hired';
  const sameCurrency = v.currency === weddingCurrency;
  return {
    vendor_id: v.id,
    wedding_id: v.wedding_id,
    currency: v.currency,
    total,
    paid,
    remaining,
    scheduled_unpaid: unpaid.reduce((acc, p) => acc + cents(p.amount), 0) / 100,
    next_due_date: dues[0] ?? null,
    status,
    paid_converted: sameCurrency ? paid : (previous?.paid_converted ?? null),
    remaining_converted: sameCurrency ? remaining : (previous?.remaining_converted ?? null),
  };
}
