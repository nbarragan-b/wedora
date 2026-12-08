import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import type { Database, Guest, Household, Side } from '@/lib/database.types';
import { ConflictError, must, supabase } from '@/lib/supabase';

export type HouseholdWithGuests = Household & { guests: Guest[] };

export function useHouseholds(weddingId: string) {
  return useQuery({
    queryKey: ['households', weddingId],
    queryFn: async (): Promise<HouseholdWithGuests[]> => {
      const [households, guests] = await Promise.all([
        supabase.from('households').select('*').eq('wedding_id', weddingId).order('name'),
        supabase.from('guests').select('*').eq('wedding_id', weddingId).order('position'),
      ]);
      const byHousehold = new Map<string, Guest[]>();
      for (const g of must(guests)) {
        const list = byHousehold.get(g.household_id) ?? [];
        list.push(g);
        byHousehold.set(g.household_id, list);
      }
      return must(households).map((h) => ({ ...h, guests: byHousehold.get(h.id) ?? [] }));
    },
  });
}

export function guestStats(households: HouseholdWithGuests[]) {
  let total = 0, yes = 0, no = 0, pending = 0;
  for (const h of households)
    for (const g of h.guests) {
      total++;
      if (g.attending === true) yes++;
      else if (g.attending === false) no++;
      else pending++;
    }
  return { total, yes, no, pending, coming: total - no };
}

let draftCount = 0;
const draftId = () => `nuevo-${++draftCount}`;

function draftHousehold(weddingId: string, name: string, side: Side, group: string | null): Household {
  const now = new Date().toISOString();
  return {
    id: draftId(),
    wedding_id: weddingId,
    name,
    side,
    group_name: group,
    rsvp_token: '',
    responded_at: null,
    rsvp_changed_at: null,
    phone: null,
    notes: null,
    created_by: null,
    created_at: now,
    updated_at: now,
  };
}

function draftGuest(h: Pick<Household, 'id' | 'wedding_id'>, name: string, isChild: boolean, position: number): Guest {
  const now = new Date().toISOString();
  return {
    id: draftId(),
    wedding_id: h.wedding_id,
    household_id: h.id,
    name,
    is_child: isChild,
    attending: null,
    attending_source: null,
    attending_updated_at: null,
    attending_updated_by: null,
    menu: 'standard',
    dietary_notes: null,
    table_id: null,
    position,
    created_at: now,
    updated_at: now,
  };
}

/**
 * Crea una o varias invitaciones (por ejemplo, al pegar una lista) con sus personas, todo junto.
 * Una invitación sin personas se carga con una persona con su nombre.
 */
export function useAddHouseholds(weddingId: string) {
  const qc = useQueryClient();
  const key = ['households', weddingId];
  return useMutation({
    mutationFn: async (v: { side: Side; group: string | null; items: { name: string; people: string[] }[] }) =>
      must(await supabase.rpc('add_households', { p_wedding: weddingId, p_side: v.side, p_group: v.group, p_items: v.items })),
    // Aparecen en la lista al toque; la recarga trae los datos definitivos (ids, link de confirmación).
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key, exact: true });
      const prev = qc.getQueryData<HouseholdWithGuests[]>(key);
      const drafts = v.items.map((item) => {
        const h = draftHousehold(weddingId, item.name, v.side, v.group);
        const people = item.people.length ? item.people : [item.name];
        return { ...h, guests: people.map((name, i) => draftGuest(h, name, false, i)) };
      });
      qc.setQueryData<HouseholdWithGuests[]>(key, (list) =>
        list ? [...list, ...drafts].sort((a, b) => a.name.localeCompare(b.name)) : list,
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

/** Edita la invitación y sus personas de una vez. Si otro la cambió desde que se abrió, no guarda. */
export function useSaveHousehold(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: Database['public']['Functions']['save_household']['Args']) => {
      const res = await supabase.rpc('save_household', v);
      if (res.error?.hint === 'conflict') throw new ConflictError();
      return must(res);
    },
    // La lista se actualiza al toque con lo editado; si falla, vuelve atrás.
    onMutate: async (v) => {
      const key = ['households', weddingId];
      await qc.cancelQueries({ queryKey: key, exact: true });
      const prev = qc.getQueryData<HouseholdWithGuests[]>(key);
      qc.setQueryData<HouseholdWithGuests[]>(key, (list) =>
        list?.map((h) => {
          if (h.id !== v.p_id) return h;
          const byId = new Map(h.guests.map((g) => [g.id, g]));
          const guests = v.p_people.map((p, i) => {
            const g = p.id ? byId.get(p.id) : undefined;
            return g ? { ...g, name: p.name, is_child: p.is_child, position: i } : draftGuest(h, p.name, p.is_child, i);
          });
          return { ...h, name: v.p_name, side: v.p_side, group_name: v.p_group, guests };
        }),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['households', weddingId], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['households', weddingId] }),
  });
}

/** Personas en la lista y confirmadas de cada lado (los que no vienen no cuentan en la lista). */
export function useSideTotals(weddingId: string) {
  return useQuery({
    queryKey: ['households', weddingId, 'side-totals'],
    queryFn: async () => must(await supabase.from('guest_side_totals').select('*').eq('wedding_id', weddingId)),
  });
}

/** Después de cambiar quién viene: la lista y los precios por persona que cuentan a los confirmados. */
function refreshGuests(qc: QueryClient, weddingId: string) {
  qc.invalidateQueries({ queryKey: ['households', weddingId] });
  qc.invalidateQueries({ queryKey: ['vendors', weddingId] });
}

export function useDeleteHousehold(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('households').delete().eq('id', id)),
    onSuccess: () => refreshGuests(qc, weddingId),
  });
}

export function useSetAttending(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { guestId: string; attending: boolean | null }) =>
      must(await supabase.from('guests').update({ attending: v.attending }).eq('id', v.guestId)),
    onSuccess: () => refreshGuests(qc, weddingId),
  });
}

/** Cada envío del link de confirmación de una familia, el último primero. */
export function useRsvpResponses(householdId: string) {
  return useQuery({
    queryKey: ['rsvp-responses', householdId],
    queryFn: async () =>
      must(
        await supabase
          .from('rsvp_responses')
          .select('*')
          .eq('household_id', householdId)
          .order('created_at', { ascending: false }),
      ),
  });
}

/** Saca el aviso "Cambió su respuesta". */
export function useMarkRsvpSeen(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (householdId: string) =>
      must(await supabase.from('households').update({ rsvp_changed_at: null }).eq('id', householdId)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['households', weddingId] }),
  });
}
