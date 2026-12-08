import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { must, supabase } from '@/lib/supabase';

const dismissedKey = (weddingId: string) => ['dismissed-suggestions', weddingId];

/** Las keys de las sugerencias de tareas que descartaron. */
export function useDismissedSuggestions(weddingId: string) {
  return useQuery({
    queryKey: dismissedKey(weddingId),
    queryFn: async () =>
      must(await supabase.from('dismissed_suggestions').select('key').eq('wedding_id', weddingId)).map((r) => r.key),
  });
}

/** Descartar una sugerencia (restore = false) o recuperarla (restore = true). Cambia al toque; si falla, vuelve. */
export function useToggleSuggestion(weddingId: string) {
  const qc = useQueryClient();
  const key = dismissedKey(weddingId);
  return useMutation({
    mutationFn: async (v: { key: string; restore: boolean }) =>
      v.restore
        ? must(await supabase.from('dismissed_suggestions').delete().eq('wedding_id', weddingId).eq('key', v.key))
        : // Si otro ya la descartó, no pasa nada.
          must(
            await supabase
              .from('dismissed_suggestions')
              .upsert({ wedding_id: weddingId, key: v.key }, { onConflict: 'wedding_id,key', ignoreDuplicates: true }),
          ),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<string[]>(key);
      qc.setQueryData<string[]>(key, (list = []) => (v.restore ? list.filter((k) => k !== v.key) : [...list, v.key]));
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
