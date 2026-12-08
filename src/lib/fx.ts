import { daysUntil, formatShortDate } from './dates.ts';
import type { Currency, ExchangeRate, Wedding } from './database.types';
import { formatMoney } from './money.ts';

/** El valor que usa la boda en automático (igual que wedding_usd_rate en la base). */
export function pickRate(rate: ExchangeRate, w: Pick<Wedding, 'fx_side' | 'fx_ebrou'>): number {
  if (w.fx_side === 'buy') return Number((w.fx_ebrou && rate.ebrou_buy) || rate.buy);
  return Number((w.fx_ebrou && rate.ebrou_sell) || rate.sell);
}

/** El tipo de cambio de hoy para una boda y de dónde sale. */
export type Fx = {
  /** Pesos por dólar. null si no hay ni cotización ni tipo de cambio manual. */
  rate: number | null;
  source: 'BROU' | 'BCU' | 'manual' | null;
  /** Día de la cotización (en automático). */
  date: string | null;
  /** La cotización tiene más de 3 días: puede estar desactualizada. */
  stale: boolean;
};

/** Igual que wedding_usd_rate: el manual, o la última cotización (si no hay ninguna, el manual de respaldo). */
export function weddingFx(
  w: Pick<Wedding, 'fx_mode' | 'fx_side' | 'fx_ebrou' | 'usd_rate'>,
  latest: ExchangeRate | null | undefined,
): Fx {
  if (w.fx_mode === 'auto' && latest) {
    const age = -(daysUntil(latest.date) ?? 0);
    return { rate: pickRate(latest, w), source: latest.source, date: latest.date, stale: age > 3 };
  }
  const manual = w.usd_rate != null ? Number(w.usd_rate) : null;
  return { rate: manual, source: manual != null ? 'manual' : null, date: null, stale: false };
}

/** "40,75": pesos por dólar, sin el signo. */
export function rateNumber(rate: number): string {
  return Number(rate).toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

/** "BROU 40,75" o "manual 40,50": para aclarar con qué se convirtió. */
export function fxShort(fx: Fx): string {
  if (fx.rate == null) return '';
  return `${fx.source === 'manual' ? 'tipo de cambio manual' : fx.source} ${rateNumber(fx.rate)}`;
}

/** "al dólar BROU de hoy (40,75)", "al dólar BROU del 5 dic (40,75)" o "al tipo de cambio manual (40,50)". */
export function fxPhrase(fx: Fx, today: string): string {
  if (fx.rate == null) return '';
  if (fx.source === 'manual') return `al tipo de cambio manual (${rateNumber(fx.rate)})`;
  const day = fx.date === today ? 'de hoy' : `del ${formatShortDate(fx.date)}`;
  return `al dólar ${fx.source} ${day} (${rateNumber(fx.rate)})`;
}

/** "La cotización del dólar es del 1 dic: puede estar desactualizada." Solo si hay algo que convertir. */
export function staleNotice(fx: Fx): string | null {
  return fx.stale && fx.date ? `La cotización del dólar es del ${formatShortDate(fx.date)}: puede estar desactualizada.` : null;
}

const toCents = (n: number) => Math.round(n * 100);

/** Convierte entre dólares y pesos (rate = pesos por dólar), redondeado al centavo. null si hace falta el tipo de cambio y no hay. */
export function convert(amount: number, from: Currency, to: Currency, rate: number | null | undefined): number | null {
  if (from === to) return Number(amount);
  if (!rate) return null;
  const value = from === 'USD' ? Number(amount) * Number(rate) : Number(amount) / Number(rate);
  return toCents(value) / 100;
}

export const otherCurrency = (c: Currency): Currency => (c === 'USD' ? 'UYU' : 'USD');

/** "≈ $ 61.125 al dólar BROU de hoy (40,75)": el equivalente de un monto en la otra moneda. */
export function equivalentText(amount: number, currency: Currency, fx: Fx, today: string): string | null {
  const to = otherCurrency(currency);
  const value = convert(amount, currency, to, fx.rate);
  if (value == null) return null;
  return `≈ ${formatMoney(value, to)} ${fxPhrase(fx, today)}`;
}
