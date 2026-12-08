import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Database, MemberRole, Wedding } from '@/lib/database.types';
import { must, supabase } from '@/lib/supabase';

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
    mutationFn: async (patch: Partial<Wedding>) =>
      must(await supabase.from('weddings').update(patch).eq('id', id).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['weddings'] }),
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
