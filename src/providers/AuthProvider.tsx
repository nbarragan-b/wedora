import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { openedFromEmailLink, supabase } from '@/lib/supabase';

type AuthState = {
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({ session: null, loading: true, signOut: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Si a este mail lo invitaron a una boda, se suma solo.
    // No se espera dentro del callback de onAuthStateChange (supabase-js lo desaconseja).
    const claimInvitations = () =>
      setTimeout(async () => {
        await supabase.rpc('claim_invitations');
        qc.invalidateQueries({ queryKey: ['weddings'] });
      }, 0);

    supabase.auth.getSession().then(({ data }) => {
      // TEMPORAL: sacar cuando haya SMTP propio.
      // Al volver del link, el SIGNED_IN puede llegar antes de suscribirse abajo: el claim se hace acá.
      if (openedFromEmailLink && data.session) claimInvitations();
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'SIGNED_IN') claimInvitations();
      if (event === 'SIGNED_OUT') qc.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return <AuthContext.Provider value={{ session, loading, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
