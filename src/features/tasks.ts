import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Database, Task } from '@/lib/database.types';
import { must, supabase } from '@/lib/supabase';

type TaskInsert = Database['public']['Tables']['tasks']['Insert'];

export function useTasks(weddingId: string) {
  return useQuery({
    queryKey: ['tasks', weddingId],
    queryFn: async () =>
      must(await supabase.from('tasks').select('*').eq('wedding_id', weddingId).order('stage').order('position')),
  });
}

export function useToggleTask(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (task: Task) =>
      must(
        await supabase
          .from('tasks')
          .update({ done_at: task.done_at ? null : new Date().toISOString() })
          .eq('id', task.id),
      ),
    // Se marca al toque; si falla, vuelve atrás.
    onMutate: async (task) => {
      await qc.cancelQueries({ queryKey: ['tasks', weddingId] });
      const prev = qc.getQueryData<Task[]>(['tasks', weddingId]);
      qc.setQueryData<Task[]>(['tasks', weddingId], (list) =>
        list?.map((t) => (t.id === task.id ? { ...t, done_at: t.done_at ? null : new Date().toISOString() } : t)),
      );
      return { prev };
    },
    onError: (_e, _t, ctx) => ctx?.prev && qc.setQueryData(['tasks', weddingId], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks', weddingId] }),
  });
}

export function useSaveTask(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (t: Omit<TaskInsert, 'wedding_id'> & { id?: string }) => {
      const { id, ...data } = t;
      return id
        ? must(await supabase.from('tasks').update(data).eq('id', id).select().single())
        : must(await supabase.from('tasks').insert({ ...data, wedding_id: weddingId }).select().single());
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', weddingId] }),
  });
}

export function useDeleteTask(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('tasks').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', weddingId] }),
  });
}
