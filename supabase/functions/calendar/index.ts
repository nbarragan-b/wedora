// Feed ICS de los vencimientos de una boda: GET /functions/v1/calendar?token=…
// Lo abren las apps de calendario (sin login): el token de cada miembro es la llave.
// Si el token no existe, 404 sin más información.
import { rest } from '../_shared/supabase.ts';
import { foldIcs } from './ics.ts';

const notFound = () => new Response('No encontrado', { status: 404 });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return notFound();
  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (!/^[0-9a-f]{32,128}$/.test(token)) return notFound();

  const res = await rest('rpc/calendar_feed', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) return new Response('Error', { status: 500 });
  const ics = (await res.json()) as string | null;
  if (!ics) return notFound();

  return new Response(req.method === 'HEAD' ? null : foldIcs(ics), {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="boda.ics"',
      'cache-control': 'private, max-age=900',
    },
  });
});
