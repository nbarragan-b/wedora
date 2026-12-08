import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { Database } from './database.types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

/** false si falta el .env: la app muestra cómo configurarlo en vez de romperse. */
export const isSupabaseConfigured = url.startsWith('http') && key.length > 20;

// TEMPORAL: sacar cuando haya SMTP propio.
/** true si la web se abrió desde el link del mail. Se lee antes de que supabase-js limpie la URL. */
export const openedFromEmailLink =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.hash.slice(1)).has('access_token');

export const supabase = createClient<Database>(
  isSupabaseConfigured ? url : 'http://localhost:54321',
  isSupabaseConfigured ? key : 'missing-key',
  {
    auth: {
      // En web usa localStorage (default); en iOS/Android, AsyncStorage.
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      // TEMPORAL: sacar cuando haya SMTP propio (volver a false).
      // En web, toma la sesión del link del mail (#access_token=…). En iOS/Android, solo código.
      detectSessionInUrl: Platform.OS === 'web',
    },
  },
);

// En el teléfono, renovar el token solo con la app en primer plano.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/**
 * Lanza el error de Supabase para que TanStack Query lo maneje.
 * Si no hubo error, `data` viene cargado (salvo en updates/deletes sin select, que no se usa).
 */
export function must<R extends { data: unknown; error: { message: string } | null }>(res: R): NonNullable<R['data']> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<R['data']>;
}

/** Otro miembro guardó el mismo registro mientras se editaba. */
export class ConflictError extends Error {
  constructor() {
    super('Otra persona cambió esto mientras lo editabas.');
    this.name = 'ConflictError';
  }
}

/**
 * Para guardar sin pisar lo que cambió otro: el update se hace con `.eq('updated_at', leído).select()`.
 * Si no actualizó ninguna fila, alguien lo cambió en el medio.
 */
export function mustUpdateOne<R extends { data: unknown[] | null; error: { message: string } | null }>(
  res: R,
): NonNullable<R['data']>[number] {
  const rows = must(res) as unknown[];
  if (!rows.length) throw new ConflictError();
  return rows[0] as NonNullable<R['data']>[number];
}
