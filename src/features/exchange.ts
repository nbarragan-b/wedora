import { useQuery } from '@tanstack/react-query';

import type { ExchangeRate, Wedding } from '@/lib/database.types';
import { weddingFx, type Fx } from '@/lib/fx';
import { must, supabase } from '@/lib/supabase';

/** La última cotización guardada: la de BROU si hay del mismo día; si no, la del BCU. */
export function useLatestRate() {
  return useQuery({
    queryKey: ['exchange-rate'],
    staleTime: 1000 * 60 * 30,
    queryFn: async (): Promise<ExchangeRate | null> => {
      const rows = must(
        await supabase
          .from('exchange_rates')
          .select('*')
          .order('date', { ascending: false })
          .order('fetched_at', { ascending: false })
          .limit(2),
      );
      return rows.find((r) => r.date === rows[0]?.date && r.source === 'BROU') ?? rows[0] ?? null;
    },
  });
}

/** El tipo de cambio de hoy de la boda (el mismo que usa la base) y de dónde sale. */
export function useFx(w: Pick<Wedding, 'fx_mode' | 'fx_side' | 'fx_ebrou' | 'usd_rate'> | null): Fx {
  const latest = useLatestRate().data;
  if (!w) return { rate: null, source: null, date: null, stale: false };
  return weddingFx(w, latest);
}
