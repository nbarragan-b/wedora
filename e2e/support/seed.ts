import type { Backend } from './backend';

/**
 * La boda de Nicolás (persona 1) y Sofía (persona 2), con Ceci de planner.
 * Se arma igual que en la app: create_wedding, invitaciones y claim_invitations.
 */
export async function seedWedding(backend: Backend): Promise<string> {
  const [{ id }] = await backend.as<{ id: string }>(
    'nico',
    `select public.create_wedding('Nicolás', 'Sofía', '2027-11-13', 'Chacra San José', 220, null) as id`,
  );
  await backend.as('nico', `select public.invite_member($1, 'sofi@ejemplo.com', 'couple', 'Sofía')`, [id]);
  await backend.as('nico', `select public.invite_member($1, 'ceci@planner.com', 'planner', 'Ceci')`, [id]);
  await backend.as('sofi', 'select public.claim_invitations()');
  await backend.as('ceci', 'select public.claim_invitations()');
  return id;
}

export async function seedVendor(
  backend: Backend,
  weddingId: string,
  v: {
    name: string;
    stage?: string;
    quoted?: number | null;
    vat?: 'included' | 'plus' | 'none';
    currency?: string;
    category?: string;
    rating?: number;
    notes?: string;
  },
): Promise<string> {
  const [{ id }] = await backend.as<{ id: string }>(
    'nico',
    `insert into vendors (wedding_id, name, stage, quoted_amount, vat_mode, currency, category_id, rating, notes)
     values ($1, $2, $3, $4, $5, $6, (select id from categories where wedding_id = $1 and name = $7), $8, $9)
     returning id`,
    [weddingId, v.name, v.stage ?? 'hired', v.quoted ?? null, v.vat ?? 'included', v.currency ?? 'USD', v.category ?? null, v.rating ?? null, v.notes ?? null],
  );
  return id;
}

export async function seedPayment(
  backend: Backend,
  weddingId: string,
  vendorId: string,
  p: { amount: number; due?: string | null; paid?: string | null; kind?: string; fx?: number },
) {
  await backend.as(
    'nico',
    `insert into payments (wedding_id, vendor_id, kind, amount, due_date, paid_at, fx_rate) values ($1, $2, $3, $4, $5, $6, $7)`,
    [weddingId, vendorId, p.kind ?? 'installment', p.amount, p.due ?? null, p.paid ?? null, p.fx ?? null],
  );
}

export async function seedHousehold(
  backend: Backend,
  weddingId: string,
  h: { name: string; side: 'a' | 'b' | 'both'; people: string[]; group?: string },
): Promise<{ id: string; token: string }> {
  await backend.as('nico', `select public.add_households($1, $2, $3, $4::jsonb)`, [
    weddingId,
    h.side,
    h.group ?? null,
    JSON.stringify([{ name: h.name, people: h.people }]),
  ]);
  const [row] = await backend.as<{ id: string; token: string }>(
    'nico',
    `select id, rsvp_token as token from households where wedding_id = $1 and name = $2`,
    [weddingId, h.name],
  );
  return row;
}

/** Cotización del dólar, como la guarda la Edge Function (con la clave secreta). */
export async function seedExchangeRate(backend: Backend, date: string, buy = 40.75, sell = 41.95) {
  await backend.db.query(`insert into exchange_rates (date, source, buy, sell) values ($1, 'BROU', $2, $3)`, [date, buy, sell]);
}

/** Qué incluye un presupuesto: [ítem, incluye]. */
export async function seedItems(backend: Backend, vendorId: string, items: [string, boolean][]) {
  await backend.as('nico', `select public.set_vendor_items($1, $2::jsonb)`, [
    vendorId,
    JSON.stringify(items.map(([label, included]) => ({ label, included }))),
  ]);
}
