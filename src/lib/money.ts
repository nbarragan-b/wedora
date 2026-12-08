import type { Currency, Wedding } from './database.types';

const formatters = new Map<Currency, Intl.NumberFormat>();

export function formatMoney(amount: number | null | undefined, currency: Currency): string {
  if (amount == null) return '—';
  let f = formatters.get(currency);
  if (!f) {
    f = new Intl.NumberFormat('es-UY', { style: 'currency', currency, maximumFractionDigits: 0 });
    formatters.set(currency, f);
  }
  return f.format(Number(amount));
}

/**
 * Pasa un monto a la moneda de la boda usando el tipo de cambio cargado (pesos por dólar).
 * Devuelve null si hace falta convertir y no hay tipo de cambio.
 */
export function toWeddingCurrency(
  amount: number | null | undefined,
  from: Currency,
  wedding: Pick<Wedding, 'currency' | 'usd_rate'>,
): number | null {
  if (amount == null) return null;
  const value = Number(amount);
  if (from === wedding.currency) return value;
  if (!wedding.usd_rate) return null;
  return from === 'USD' ? value * Number(wedding.usd_rate) : value / Number(wedding.usd_rate);
}

/** Convierte "1.234,50" o "1234.5" a número. Devuelve null si no es válido. */
export function parseAmount(text: string): number | null {
  const clean = text.trim().replace(/[^\d.,-]/g, '');
  if (!clean) return null;
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
