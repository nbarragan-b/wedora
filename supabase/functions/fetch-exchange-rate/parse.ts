// Lee las respuestas de datosUruguay.com. Sin dependencias de Deno: se prueba con `npm test`.

export type Rate = {
  date: string;
  source: 'BROU' | 'BCU';
  buy: number;
  sell: number;
  ebrou_buy: number | null;
  ebrou_sell: number | null;
};

/** Pesos por dólar con sentido. Fuera de 20..80 es un dato roto. */
export const inRange = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 20 && n <= 80;

const toNumber = (v: unknown): unknown => (typeof v === 'string' && v.trim() ? Number(v) : v);

/** Fecha "AAAA-MM-DD" en Montevideo. */
export function montevideoDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo' }).format(new Date(iso));
}

/**
 * BROU: { data: { buy, sell, as_of, ... } }. eBROU no está documentado: se toma si viene
 * como ebrou_buy/ebrou_sell o como ebrou: { buy, sell }.
 */
export function parseBrou(body: unknown): Rate | null {
  const d = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!d || typeof d !== 'object') return null;
  const buy = toNumber(d.buy);
  const sell = toNumber(d.sell);
  if (!inRange(buy) || !inRange(sell)) return null;
  const ebrou = (d.ebrou && typeof d.ebrou === 'object' ? d.ebrou : {}) as Record<string, unknown>;
  const ebrouBuy = toNumber(d.ebrou_buy ?? ebrou.buy);
  const ebrouSell = toNumber(d.ebrou_sell ?? ebrou.sell);
  const asOf = typeof d.as_of === 'string' && !Number.isNaN(Date.parse(d.as_of)) ? d.as_of : new Date().toISOString();
  return {
    date: montevideoDate(asOf),
    source: 'BROU',
    buy,
    sell,
    ebrou_buy: inRange(ebrouBuy) ? ebrouBuy : null,
    ebrou_sell: inRange(ebrouSell) ? ebrouSell : null,
  };
}

/** BCU: { data: [{ date, value }, ...] }. Un solo valor por día: compra = venta. */
export function parseBcu(body: unknown): Rate | null {
  const list = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(list)) return null;
  const latest = list
    .filter((r): r is { date: string; value: unknown } => typeof r?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const value = toNumber(latest?.value);
  if (!latest || !inRange(value)) return null;
  return { date: latest.date, source: 'BCU', buy: value, sell: value, ebrou_buy: null, ebrou_sell: null };
}
