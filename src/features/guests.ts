import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Guest, Household, Side } from '@/lib/database.types';
import { must, supabase } from '@/lib/supabase';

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

/** Crea una invitación (familia) con sus personas, una por línea. */
export function useAddHousehold(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { name: string; side: Side; group: string | null; people: string[] }) => {
      const household = must(
        await supabase
          .from('households')
          .insert({ wedding_id: weddingId, name: v.name, side: v.side, group_name: v.group })
          .select()
          .single(),
      );
      const people = v.people.length ? v.people : [v.name];
      must(
        await supabase.from('guests').insert(
          people.map((name, i) => ({ wedding_id: weddingId, household_id: household.id, name, position: i })),
        ),
      );
      return household;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['households', weddingId] }),
  });
}

export function useDeleteHousehold(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('households').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['households', weddingId] }),
  });
}

export function useSetAttending(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { guestId: string; attending: boolean | null }) =>
      must(await supabase.from('guests').update({ attending: v.attending }).eq('id', v.guestId)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['households', weddingId] }),
  });
}
