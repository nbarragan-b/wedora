import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { supabase } from '@/lib/supabase';

/** Tabla de la base → claves de caché que hay que refrescar cuando cambia. */
const TABLE_KEYS: Record<string, string[][]> = {
  weddings: [['weddings']],
  members: [['members'], ['me']],
  categories: [['categories']],
  vendors: [['vendors'], ['categories']],
  payments: [['payments'], ['vendors']],
  households: [['households']],
  guests: [['households']],
  rsvp_responses: [['rsvp-responses'], ['households']],
  tasks: [['tasks']],
  dismissed_suggestions: [['dismissed-suggestions']],
  seating_tables: [['tables']],
  floor_plans: [['floor-plan']],
  timeline_items: [['timeline']],
  songs: [['songs']],
};

/**
 * Escucha los cambios de los otros dos (pareja/planner) y refresca la caché.
 * Nota: Supabase no filtra eventos DELETE por columna; los borrados de otros
 * se ven al volver a la pantalla o al refrescar.
 */
export function useWeddingRealtime(weddingId: string | undefined) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!weddingId) return;
    const channel = supabase.channel(`wedding:${weddingId}`);
    for (const table of Object.keys(TABLE_KEYS)) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: table === 'weddings' ? `id=eq.${weddingId}` : `wedding_id=eq.${weddingId}`,
        },
        () => {
          for (const key of TABLE_KEYS[table]) qc.invalidateQueries({ queryKey: key });
        },
      );
    }
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [weddingId, qc]);
}
