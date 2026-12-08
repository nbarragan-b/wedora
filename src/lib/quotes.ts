import type { Currency, Vendor } from './database.types';
import { todayISO } from './dates.ts';
import { convert } from './fx.ts';
import { normalizeName } from './text.ts';

/** Qué suele incluir (o no) un presupuesto de cada rubro. Son sugerencias: se agregan con un toque. */
const BY_CATEGORY: Record<string, string[]> = {
  salon: ['Horas de uso', 'Capacidad', 'Mobiliario', 'Estacionamiento', 'Generador eléctrico'],
  catering: ['Recepción', 'Entrada', 'Plato principal', 'Postre', 'Menús especiales', 'Mozos', 'Barra de tragos'],
  bebida: ['Barra libre', 'Espumante para el brindis', 'Bartenders', 'Hielo'],
  'foto y video': ['Horas de cobertura', 'Cantidad de fotos editadas', 'Álbum impreso', 'Video resumen', 'Drone'],
  'musica y dj': ['Horas de música', 'Sonido', 'Iluminación', 'Pista LED', 'Música en la ceremonia'],
  'ambientacion y flores': ['Centros de mesa', 'Ramo', 'Arco de la ceremonia', 'Montaje y desmontaje'],
  belleza: ['Prueba previa', 'Peinado', 'Maquillaje', 'Traslado'],
  'torta y mesa dulce': ['Torta', 'Mesa dulce', 'Cantidad de porciones'],
  invitaciones: ['Diseño', 'Impresión', 'Versión digital'],
  transporte: ['Auto de los novios', 'Traslado de invitados', 'Horas'],
};

/** Las sugerencias para un rubro que todavía no están en la lista. */
export function itemSuggestions(categoryName: string | null | undefined, current: string[]): string[] {
  const list = BY_CATEGORY[normalizeName(categoryName ?? '')] ?? [];
  const taken = new Set(current.map(normalizeName));
  return list.filter((label) => !taken.has(normalizeName(label)));
}

/**
 * Las filas de la comparación: cada ítem que aparezca en algún presupuesto, una sola vez (sin importar
 * mayúsculas ni tildes), en el orden en que aparecen.
 */
export function compareRows(items: { vendor_id: string; label: string; included: boolean }[], vendorIds: string[]) {
  const rows = new Map<string, { label: string; cells: Map<string, boolean> }>();
  for (const id of vendorIds) {
    for (const it of items.filter((x) => x.vendor_id === id)) {
      const key = normalizeName(it.label);
      const row = rows.get(key) ?? { label: it.label.trim(), cells: new Map<string, boolean>() };
      if (!row.cells.has(id)) row.cells.set(id, it.included);
      rows.set(key, row);
    }
  }
  // true = incluye · false = no incluye · null = ese proveedor no lo mencionó.
  return [...rows.values()].map((r) => ({ label: r.label, cells: vendorIds.map((id) => r.cells.get(id) ?? null) }));
}

/**
 * Destacados de la comparación. "Más barato": el total con IVA más bajo; si hay monedas distintas, se compara
 * todo al cambio de hoy (sin tipo de cambio, no se marca). "Mejor valorado": las estrellas más altas.
 * Si todos empatan, no se marca a ninguno.
 */
export function highlights(vendors: Pick<Vendor, 'id' | 'total_amount' | 'currency' | 'rating'>[], to: Currency, rate: number | null) {
  const priced = vendors.filter((v) => v.total_amount != null);
  const mixed = new Set(priced.map((v) => v.currency)).size > 1;
  const values = priced.map((v) => ({ id: v.id, value: convert(Number(v.total_amount), v.currency, to, rate) }));
  let cheapest: string[] = [];
  if (values.length >= 2 && values.every((x) => x.value != null)) {
    const min = Math.min(...values.map((x) => x.value!));
    cheapest = values.filter((x) => x.value === min).map((x) => x.id);
    if (cheapest.length === vendors.length) cheapest = [];
  }
  const rated = vendors.filter((v) => v.rating != null);
  let best: string[] = [];
  if (rated.length) {
    const max = Math.max(...rated.map((v) => Number(v.rating)));
    best = rated.filter((v) => Number(v.rating) === max).map((v) => v.id);
    if (best.length === vendors.length) best = [];
  }
  return { cheapest, best, mixed, missingRate: mixed && !rate };
}

/** El presupuesto de alguien que todavía cotiza ya venció. */
export function quoteExpired(v: Pick<Vendor, 'stage' | 'quote_valid_until'>, today = todayISO()): boolean {
  return v.stage === 'quoting' && !!v.quote_valid_until && v.quote_valid_until < today;
}
