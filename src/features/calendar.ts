import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { must, supabase } from '@/lib/supabase';

/** El token de calendario del usuario actual para esta boda (lo crea la primera vez). Es solo suyo. */
export function useCalendarToken(weddingId: string) {
  return useQuery({
    queryKey: ['calendar-token', weddingId],
    staleTime: Infinity,
    queryFn: async () => must(await supabase.rpc('my_calendar_token', { p_wedding: weddingId })),
  });
}

/** Token nuevo: el link anterior deja de funcionar. */
export function useRegenerateCalendarToken(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => must(await supabase.rpc('regenerate_calendar_token', { p_wedding: weddingId })),
    onSuccess: (token) => qc.setQueryData(['calendar-token', weddingId], token),
  });
}

/** Link del feed (Edge Function `calendar`): https para copiar y webcal:// para suscribirse con un toque. */
export function calendarUrls(token: string) {
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  const https = `${base}/functions/v1/calendar?token=${token}`;
  return { https, webcal: https.replace(/^https?:\/\//, 'webcal://') };
}
