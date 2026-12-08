import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Database, MemberRole, Wedding } from '@/lib/database.types';
import { must, mustUpdateOne, supabase } from '@/lib/supabase';

type CreateArgs = Database['public']['Functions']['create_wedding']['Args'];

export function useCreateWedding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: CreateArgs) => must(await supabase.rpc('create_wedding', args)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['weddings'] }),
  });
}

export function useUpdateWedding(id: string) {
  const qc = useQueryClient();
  return useMutation({
    /** `updated_at` es el que se leyó: si otro cambió los datos en el medio, no se pisan. */
    mutationFn: async ({ updated_at, ...patch }: Partial<Wedding> & { updated_at: string }) =>
      mustUpdateOne(await supabase.from('weddings').update(patch).eq('id', id).eq('updated_at', updated_at).select()),
    // La boda guardada ya queda en la caché: se vuelve sin esperar la recarga.
    onSuccess: (row) => qc.setQueriesData<Wedding[]>({ queryKey: ['weddings'] }, (list) => list?.map((w) => (w.id === row.id ? row : w))),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['weddings'] });
      // Los precios por persona dependen de los invitados previstos.
      qc.invalidateQueries({ queryKey: ['vendors', id] });
      qc.invalidateQueries({ queryKey: ['categories', id] });
    },
  });
}

export function useMembers(weddingId: string) {
  return useQuery({
    queryKey: ['members', weddingId],
    queryFn: async () =>
      must(await supabase.from('members').select('*').eq('wedding_id', weddingId).order('created_at')),
  });
}

export function useInvitations(weddingId: string) {
  return useQuery({
    queryKey: ['invitations', weddingId],
    queryFn: async () =>
      must(
        await supabase
          .from('invitations')
          .select('*')
          .eq('wedding_id', weddingId)
          .is('accepted_at', null)
          .order('created_at'),
      ),
  });
}

export function useInvite(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { email: string; role: MemberRole; name?: string }) =>
      must(
        await supabase.rpc('invite_member', {
          p_wedding: weddingId,
          p_email: v.email,
          p_role: v.role,
          p_display_name: v.name ?? null,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invitations', weddingId] }),
  });
}

export function useClaimInvitations() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => must(await supabase.rpc('claim_invitations')),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['weddings'] }),
  });
}
