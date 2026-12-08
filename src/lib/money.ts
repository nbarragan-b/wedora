import type { Currency, Payment, VatMode } from './database.types';

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * "US$ 3.660". Con `cents`, muestra los centavos cuando los hay ("US$ 1.506,16"): para desgloses
 * de IVA y cálculos de pagos, donde redondear a la unidad confundiría.
 */
export function formatMoney(amount: number | null | undefined, currency: Currency, opts?: { cents?: boolean }): string {
  if (amount == null) return '—';
  const value = Number(amount);
  const digits = opts?.cents && Math.round(value * 100) % 100 !== 0 ? 2 : 0;
  const key = `${currency}:${digits}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('es-UY', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
    formatters.set(key, f);
  }
  return f.format(value);
}

// En centavos enteros: así el redondeo da igual que round(x, 2) en Postgres (las mitades, hacia arriba).
const toCents = (n: number) => Math.round(Number(n) * 100);

/** Precio cotizado → IVA y total. Igual que el trigger compute_vendor_total de la base. */
export function withVat(quoted: number, mode: VatMode, rate: number) {
  const cents = toCents(quoted);
  const totalCents = mode === 'plus' ? Math.round((cents * (100 + rate)) / 100) : cents;
  return { quoted: cents / 100, vat: (totalCents - cents) / 100, total: totalCents / 100 };
}

/** "US$ 3.000 + IVA 22% (US$ 660) = US$ 3.660". */
export function vatLine(quoted: number, rate: number, currency: Currency): string {
  const v = withVat(quoted, 'plus', rate);
  const m = (n: number) => formatMoney(n, currency, { cents: true });
  return `${m(v.quoted)} + IVA ${rate}% (${m(v.vat)}) = ${m(v.total)}`;
}

/**
 * Botones rápidos del formulario de pago, sobre el total con IVA. `others` son los demás pagos del
 * proveedor (sin el que se está editando): el saldo restante descuenta lo pagado y lo pendiente ya cargado.
 */
export function quickPayments(total: number, others: Pick<Payment, 'amount' | 'paid_at'>[]) {
  const t = toCents(total);
  const sum = (list: typeof others) => list.reduce((acc, p) => acc + toCents(p.amount), 0);
  const paid = sum(others.filter((p) => p.paid_at));
  const pending = sum(others.filter((p) => !p.paid_at));
  return {
    pct30: Math.round((t * 30) / 100) / 100,
    pct50: Math.round((t * 50) / 100) / 100,
    remaining: Math.max(0, t - paid - pending) / 100,
    paid: paid / 100,
    pending: pending / 100,
  };
}

/** Tipo de cambio en pesos por dólar: "$ 41,95". */
export function formatRate(rate: number | null | undefined): string {
  if (rate == null) return '—';
  return `$ ${Number(rate).toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;
}

// Parte entera: cifras sueltas ("1500") o agrupadas de a tres con punto ("1.500", "12.000.000").
const INTEGER = /^(\d*|[1-9]\d{0,2}(\.\d{3})+)$/;
const THOUSANDS = /^[1-9]\d{0,2}(\.\d{3})+$/;

/**
 * Lee un monto en formato uruguayo: el punto separa miles y la coma, decimales.
 * "1.500" → 1500 · "1.500,50" → 1500.5 · "$ 12.000" → 12000.
 * Sin coma, si después del último punto no hay exactamente 3 cifras, el punto es decimal: "12.5" → 12.5.
 * Devuelve null si no es un monto válido (negativo, letras, puntos mal puestos).
 */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/US\$|U\$S|U\$|\$|USD|UYU|\s/gi, '');
  if (!/^[\d.,]+$/.test(clean) || !/\d/.test(clean)) return null;

  const [whole, decimals, ...extra] = clean.split(',');
  if (extra.length || decimals?.includes('.')) return null;

  let integer = whole;
  let fraction = decimals ?? '';
  const lastDot = whole.lastIndexOf('.');
  if (decimals === undefined && lastDot !== -1 && !THOUSANDS.test(whole)) {
    const after = whole.slice(lastDot + 1);
    // "12345.678" no es ni miles bien escritos ni un decimal claro. "0.500" sí es decimal.
    if (/^\d{3}$/.test(after) && !/^0?$/.test(whole.slice(0, lastDot))) return null;
    integer = whole.slice(0, lastDot);
    fraction = after;
  }
  if (!INTEGER.test(integer) || !/^\d*$/.test(fraction)) return null;

  const n = Number(`${integer.replace(/\./g, '') || '0'}.${fraction || '0'}`);
  return Number.isFinite(n) ? n : null;
}

/** Monto guardado → texto para editarlo, en el formato que lee parseAmount: 1500.5 → "1500,5". */
export function amountToInput(n: number | null | undefined): string {
  return n == null ? '' : String(Number(n)).replace('.', ',');
}
