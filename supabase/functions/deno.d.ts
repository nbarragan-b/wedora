// Lo mínimo de Deno que usan las Edge Functions, para que `npm run typecheck` también las revise.
// Deno no lee este archivo: en producción usa sus propios tipos.
declare namespace Deno {
  const env: { get(key: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): void;
}
