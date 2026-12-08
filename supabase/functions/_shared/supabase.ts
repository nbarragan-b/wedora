// Llamadas a la API REST de Supabase con la clave secreta (saltea RLS). Solo para Edge Functions.

/** La clave secreta nueva (SUPABASE_SECRET_KEYS) o, si no hay, la service_role de siempre. */
function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    const first = Object.values(JSON.parse(keys) as Record<string, string>)[0];
    if (first) return first;
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new Error('Falta la clave secreta de Supabase');
  return legacy;
}

export function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const key = secretKey();
  const headers = new Headers(init.headers);
  headers.set('apikey', key);
  // Las claves viejas son JWT y van también como Bearer; las nuevas (sb_secret_…) solo en apikey.
  if (key.startsWith('eyJ')) headers.set('authorization', `Bearer ${key}`);
  return fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers });
}
