import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Category, CategoryNeed, CategoryStatus } from '@/lib/database.types';
import { must, mustUpdateOne, supabase } from '@/lib/supabase';

/** Rubros con su estado: si falta, si está resuelto y cuánto hay comprometido. */
export function useCategories(weddingId: string) {
  return useQuery({
    queryKey: ['categories', weddingId],
    queryFn: async () =>
      must(await supabase.from('category_status').select('*').eq('wedding_id', weddingId).order('position')),
  });
}

/** Pone en la lista de rubros lo que devolvió la base, sin esperar la recarga (los conteos llegan después). */
function putCategory(list: CategoryStatus[] | undefined, row: Category): CategoryStatus[] | undefined {
  if (!list) return list;
  const prev = list.find((c) => c.category_id === row.id);
  const resolved = prev?.resolved ?? false;
  const next: CategoryStatus = {
    category_id: row.id,
    wedding_id: row.wedding_id,
    name: row.name,
    need: row.need,
    budget_estimate: row.budget_estimate,
    position: row.position,
    vendor_count: prev?.vendor_count ?? 0,
    hired_count: prev?.hired_count ?? 0,
    quoting_count: prev?.quoting_count ?? 0,
    resolved,
    missing: row.need === 'needed' && !resolved,
    committed: prev?.committed ?? 0,
    updated_at: row.updated_at,
  };
  return (prev ? list.map((c) => (c.category_id === row.id ? next : c)) : [...list, next]).sort((a, b) => a.position - b.position);
}

function useInvalidateCategories(weddingId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['categories', weddingId] });
    qc.invalidateQueries({ queryKey: ['vendors', weddingId] });
  };
}

const DUPLICATE = 'Ya hay un rubro con ese nombre.';

/** Crea o edita un rubro. Al crearlo, va al final de la lista. */
export function useSaveCategory(weddingId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateCategories(weddingId);
  return useMutation({
    mutationFn: async (c: {
      id?: string;
      updated_at?: string;
      name: string;
      need: CategoryNeed;
      budget_estimate?: number | null;
      position?: number;
    }) => {
      const { id, updated_at, ...data } = c;
      if (!id) {
        const res = await supabase
          .from('categories')
          .insert({ ...data, wedding_id: weddingId })
          .select()
          .single();
        if (res.error?.code === '23505') throw new Error(DUPLICATE);
        return must(res);
      }
      const res = await supabase.from('categories').update(data).eq('id', id).eq('updated_at', updated_at!).select();
      if (res.error?.code === '23505') throw new Error(DUPLICATE);
      return mustUpdateOne(res);
    },
    onSuccess: (row) => qc.setQueryData<CategoryStatus[]>(['categories', weddingId], (list) => putCategory(list, row)),
    onSettled: invalidate,
  });
}

/** "No lo necesitamos" y similares: sale de "Qué falta" al toque; si falla, vuelve. */
export function useSetCategoryNeed(weddingId: string) {
  const qc = useQueryClient();
  const key = ['categories', weddingId];
  const invalidate = useInvalidateCategories(weddingId);
  return useMutation({
    mutationFn: async (v: { id: string; need: CategoryNeed }) =>
      must(await supabase.from('categories').update({ need: v.need }).eq('id', v.id)),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CategoryStatus[]>(key);
      qc.setQueryData<CategoryStatus[]>(key, (list) =>
        list?.map((c) => (c.category_id === v.id ? { ...c, need: v.need, missing: v.need === 'needed' && !c.resolved } : c)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: invalidate,
  });
}

/** Guarda el orden nuevo: solo actualiza los rubros que cambiaron de lugar. */
export function useReorderCategories(weddingId: string) {
  const qc = useQueryClient();
  const key = ['categories', weddingId];
  return useMutation({
    mutationFn: async (ordered: CategoryStatus[]) => {
      const changed = ordered.map((c, i) => ({ c, position: i + 1 })).filter(({ c, position }) => c.position !== position);
      for (const { c, position } of changed) {
        must(await supabase.from('categories').update({ position }).eq('id', c.category_id));
      }
    },
    // Se mueve al toque; si falla, vuelve atrás.
    onMutate: async (ordered) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CategoryStatus[]>(key);
      qc.setQueryData<CategoryStatus[]>(key, ordered.map((c, i) => ({ ...c, position: i + 1 })));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

/** Borra un rubro. Si tiene proveedores, primero los mueve a `moveTo`. */
export function useDeleteCategory(weddingId: string) {
  const invalidate = useInvalidateCategories(weddingId);
  return useMutation({
    mutationFn: async (v: { id: string; moveTo?: string }) => {
      if (v.moveTo) {
        must(await supabase.from('vendors').update({ category_id: v.moveTo }).eq('category_id', v.id));
      }
      const res = await supabase.from('categories').delete().eq('id', v.id);
      if (res.error?.code === '23503') throw new Error('Este rubro tiene proveedores: movelos a otro rubro antes de borrarlo.');
      return must(res);
    },
    onSuccess: invalidate,
  });
}
