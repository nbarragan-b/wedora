import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Member, Wedding } from '@/lib/database.types';
import { must, supabase } from '@/lib/supabase';
import { useWeddingRealtime } from '@/features/realtime';

import { useAuth } from './AuthProvider';

type WeddingState = {
  weddings: Wedding[];
  wedding: Wedding | null;
  me: Member | null;
  loading: boolean;
  selectWedding: (id: string) => void;
};

const WeddingContext = createContext<WeddingState>({
  weddings: [],
  wedding: null,
  me: null,
  loading: true,
  selectWedding: () => {},
});

const SELECTED_KEY = 'wedora-selected-wedding';

export function WeddingProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(SELECTED_KEY).then(setSelectedId).catch(() => {});
  }, []);

  // RLS devuelve solo las bodas donde el usuario es miembro.
  const weddingsQ = useQuery({
    queryKey: ['weddings', userId],
    enabled: !!userId,
    queryFn: async () => must(await supabase.from('weddings').select('*').order('created_at')),
  });

  const weddings = useMemo(() => weddingsQ.data ?? [], [weddingsQ.data]);
  const wedding = weddings.find((w) => w.id === selectedId) ?? weddings[0] ?? null;

  const meQ = useQuery({
    queryKey: ['me', wedding?.id, userId],
    enabled: !!wedding && !!userId,
    queryFn: async () => {
      const res = await supabase
        .from('members')
        .select('*')
        .eq('wedding_id', wedding!.id)
        .eq('user_id', userId!)
        .maybeSingle();
      if (res.error) throw new Error(res.error.message);
      return res.data; // puede ser null
    },
  });

  useWeddingRealtime(wedding?.id);

  const selectWedding = (id: string) => {
    setSelectedId(id);
    AsyncStorage.setItem(SELECTED_KEY, id).catch(() => {});
  };

  return (
    <WeddingContext.Provider
      value={{
        weddings,
        wedding,
        me: meQ.data ?? null,
        loading: !!userId && weddingsQ.isPending,
        selectWedding,
      }}>
      {children}
    </WeddingContext.Provider>
  );
}

export const useWeddingState = () => useContext(WeddingContext);

/** Para pantallas dentro de (app): ahí siempre hay boda elegida. */
export function useWedding(): Wedding {
  const { wedding } = useContext(WeddingContext);
  if (!wedding) throw new Error('useWedding se usó fuera de una boda');
  return wedding;
}
