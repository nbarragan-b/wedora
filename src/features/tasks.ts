import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Database, Task } from '@/lib/database.types';
import type { TaskSuggestion } from '@/lib/taskSuggestions';
import { must, mustUpdateOne, supabase } from '@/lib/supabase';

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
          .eq('id', task.id)
          .select()
          .single(),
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
    onSuccess: (row) => qc.setQueryData<Task[]>(['tasks', weddingId], (list) => list?.map((t) => (t.id === row.id ? row : t))),
    onError: (_e, _t, ctx) => ctx?.prev && qc.setQueryData(['tasks', weddingId], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks', weddingId] }),
  });
}

/** Al guardar, la lista ya queda con la tarea: se vuelve sin esperar la recarga. */
export function useSaveTask(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (t: Omit<TaskInsert, 'wedding_id'> & { id?: string }) => {
      const { id, updated_at, ...data } = t;
      if (!id) return must(await supabase.from('tasks').insert({ ...data, wedding_id: weddingId }).select().single());
      return mustUpdateOne(await supabase.from('tasks').update(data).eq('id', id).eq('updated_at', updated_at!).select());
    },
    onSuccess: (row) =>
      qc.setQueryData<Task[]>(['tasks', weddingId], (list) =>
        list ? (list.some((t) => t.id === row.id) ? list.map((t) => (t.id === row.id ? row : t)) : [...list, row]) : list,
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks', weddingId] }),
  });
}

export function useDeleteTask(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('tasks').delete().eq('id', id)),
    onSuccess: (_r, id) => qc.setQueryData<Task[]>(['tasks', weddingId], (list) => list?.filter((t) => t.id !== id)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks', weddingId] }),
  });
}

let draftCount = 0;

/**
 * Agrega una o varias sugerencias como tareas (con su suggestion_key, la fecha límite y el responsable
 * sugerido). Aparecen al toque en "Mis tareas". Si otro ya agregó alguna, esa se ignora.
 */
export function useAddSuggestedTasks(weddingId: string) {
  const qc = useQueryClient();
  const key = ['tasks', weddingId];
  return useMutation({
    mutationFn: async (items: { suggestion: TaskSuggestion; due_date: string | null }[]) =>
      must(
        await supabase
          .from('tasks')
          .upsert(
            items.map(({ suggestion: s, due_date }, i) => ({
              wedding_id: weddingId,
              title: s.title,
              stage: s.stage,
              assignee: s.assignee,
              due_date,
              suggestion_key: s.key,
              position: i,
            })),
            { onConflict: 'wedding_id,suggestion_key', ignoreDuplicates: true },
          )
          .select(),
      ),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Task[]>(key);
      const now = new Date().toISOString();
      const drafts: Task[] = items.map(({ suggestion: s, due_date }, i) => ({
        id: `nueva-${++draftCount}`,
        wedding_id: weddingId,
        title: s.title,
        stage: s.stage,
        assignee: s.assignee,
        due_date,
        done_at: null,
        notes: null,
        position: i,
        suggestion_key: s.key,
        created_by: null,
        created_at: now,
        updated_at: now,
      }));
      qc.setQueryData<Task[]>(key, (list) => (list ? [...list, ...drafts] : list));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
