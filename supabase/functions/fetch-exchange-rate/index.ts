// Trae la cotización del dólar y la guarda en exchange_rates. La llama pg_cron cada 3 horas.
// Primero BROU (compra y venta, con eBROU si viene); si falla o devuelve 503, BCU.
// Si fallan las dos, no guarda nada. Datos de datosUruguay.com (CC BY 4.0).
import { rest } from '../_shared/supabase.ts';
import { parseBcu, parseBrou, type Rate } from './parse.ts';

const SOURCES = [
  { url: 'https://datosuruguay.com/api/v1/exchange-rates/usd/quote', parse: parseBrou },
  { url: 'https://datosuruguay.com/api/v1/exchange-rates/usd', parse: parseBcu },
];

async function fetchRate(errors: string[]): Promise<Rate | null> {
  for (const { url, parse } of SOURCES) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        errors.push(`${url} → ${res.status}`);
        continue;
      }
      const rate = parse(await res.json());
      if (rate) return rate;
      errors.push(`${url} → respuesta inválida o fuera de rango`);
    } catch (e) {
      errors.push(`${url} → ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return null;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) {
    return new Response('No autorizado', { status: 401 });
  }

  const errors: string[] = [];
  const rate = await fetchRate(errors);
  if (!rate) return Response.json({ saved: false, errors }, { status: 502 });

  // Una fila por día y fuente: la última consulta del día reemplaza a la anterior.
  const res = await rest('exchange_rates?on_conflict=date,source', {
    method: 'POST',
    headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ ...rate, fetched_at: new Date().toISOString() }),
  });
  if (!res.ok) return Response.json({ saved: false, errors: [...errors, await res.text()] }, { status: 500 });
  return Response.json({ saved: true, rate, errors });
});
