/** Fechas "AAAA-MM-DD" siempre como fecha local (nunca UTC). */
export function parseDate(value: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isValidISODate(value: string): boolean {
  const d = parseDate(value);
  return !!d && toISO(d) === value;
}

/** Date → "AAAA-MM-DD" con la fecha local. */
export function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Para guardar: la fecha si es válida; si está vacía o mal escrita, null. */
export const dateOrNull = (v: string) => (v && isValidISODate(v) ? v : null);

/** Fecha local "AAAA-MM-DD" de un timestamp ("2026-12-08T02:00:00Z" en Uruguay es el 7). */
export function localDate(timestamp: string | null | undefined): string | null {
  if (!timestamp) return null;
  const d = new Date(timestamp);
  return Number.isNaN(d.getTime()) ? null : toISO(d);
}

export function formatShortDate(value: string | null | undefined): string {
  const d = parseDate(value);
  return d ? d.toLocaleDateString('es-UY', { day: 'numeric', month: 'short' }).replace('.', '') : '';
}

export function formatLongDate(value: string | null | undefined): string {
  const d = parseDate(value);
  if (!d) return '';
  const s = d.toLocaleDateString('es-UY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function daysUntil(value: string | null | undefined): number | null {
  const d = parseDate(value);
  const t = parseDate(todayISO());
  return d && t ? Math.round((d.getTime() - t.getTime()) / 86_400_000) : null;
}

export function isOverdue(value: string | null | undefined): boolean {
  return !!value && value < todayISO();
}
