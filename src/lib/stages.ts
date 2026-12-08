import { parseDate, toISO } from './dates.ts';
import type { TaskStage } from './database.types';

export const STAGE_ORDER: TaskStage[] = ['12m', '9m', '6m', '3m', '1m', '1w'];

/** "AAAA-MM-DD" más (o menos) n meses. Si el día no existe, el último del mes: 31 may − 3 meses = 28 feb. */
export function addMonths(iso: string, months: number): string {
  const d = parseDate(iso)!;
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), last));
  return toISO(target);
}

export function addDays(iso: string, days: number): string {
  const d = parseDate(iso)!;
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/** Hasta qué día va cada etapa (inclusive): 9, 6, 3 y 1 mes antes, una semana antes y el día de la boda. */
function stageEnds(wedding: string): Record<TaskStage, string> {
  return {
    '12m': addMonths(wedding, -9),
    '9m': addMonths(wedding, -6),
    '6m': addMonths(wedding, -3),
    '3m': addMonths(wedding, -1),
    '1m': addDays(wedding, -7),
    '1w': wedding,
  };
}

export type StageRange = {
  stage: TaskStage;
  start: string;
  end: string;
  /** La etapa en la que están hoy ("Ahora"). */
  current: boolean;
  /** Ya terminó. */
  past: boolean;
};

/**
 * Rangos de cada etapa con fechas reales, desde la fecha de la boda. null si todavía no la cargaron.
 * 12m va desde hoy hasta 9 meses antes (si ya pasó, desde 12 meses antes); cada etapa siguiente empieza
 * donde termina la anterior. Después de la boda ninguna es la actual.
 */
export function stageRanges(wedding: string | null | undefined, today: string): Record<TaskStage, StageRange> | null {
  if (!wedding || !parseDate(wedding)) return null;
  const ends = stageEnds(wedding);
  const result = {} as Record<TaskStage, StageRange>;
  let previous: string | null = null;
  for (const stage of STAGE_ORDER) {
    const end = ends[stage];
    const start = previous ?? (today <= end ? today : addMonths(wedding, -12));
    const current = (previous == null || previous < today) && today <= end;
    result[stage] = { stage, start, end, current, past: end < today };
    previous = end;
  }
  return result;
}

/** La etapa que corresponde a una fecha límite (la primera que termina ese día o después). */
export function stageForDate(due: string, wedding: string): TaskStage {
  const ends = stageEnds(wedding);
  return STAGE_ORDER.find((s) => due <= ends[s]) ?? '1w';
}

/** Fecha límite para una sugerencia que se agrega: el fin del rango, o en 14 días si el rango ya pasó. */
export function suggestionDueDate(stage: TaskStage, ranges: Record<TaskStage, StageRange> | null, today: string): string | null {
  if (!ranges) return null;
  const end = ranges[stage].end;
  return end < today ? addDays(today, 14) : end;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "Entre el 13 feb y el 13 may 2027" (con el año en las dos si son distintos). */
export function formatRange(r: Pick<StageRange, 'start' | 'end'>): string {
  const a = parseDate(r.start)!;
  const b = parseDate(r.end)!;
  const day = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const from = a.getFullYear() === b.getFullYear() ? day(a) : `${day(a)} ${a.getFullYear()}`;
  return `Entre el ${from} y el ${day(b)} ${b.getFullYear()}`;
}
