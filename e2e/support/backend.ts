/// <reference types="node" />
// Supabase simulado para los tests de punta a punta. No son datos inventados: es la base real
// (todas las migraciones, triggers, vistas y RLS) en PGlite, con una traducción mínima de la API
// REST (PostgREST) y de Auth que usa la app. Cada pedido corre con el rol y la sesión de quien lo hace.
import { PGlite, type Transaction } from '@electric-sql/pglite';
import type { Page, Route } from '@playwright/test';
import path from 'node:path';

import { migrationFiles, readMigrations, SUPABASE_STUB } from '../../supabase/tests/supabase-stub.mjs';

export const USERS = {
  nico: { id: '11111111-1111-1111-1111-111111111111', email: 'nico@ejemplo.com', name: 'Nicolás' },
  sofi: { id: '22222222-2222-2222-2222-222222222222', email: 'sofi@ejemplo.com', name: 'Sofía' },
  ceci: { id: '33333333-3333-3333-3333-333333333333', email: 'ceci@planner.com', name: 'Ceci' },
} as const;
export type UserKey = keyof typeof USERS;

type Claims = { sub: string; email: string; role: 'authenticated' } | null;
type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
type FnSignature = { names: string[]; types: string[]; ret: string };

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw Object.assign(new Error(`Nombre inválido: ${name}`), { code: 'PGRST100' });
  return `"${name}"`;
};

export class Backend {
  /** Demoras de la base: sirven para probar que la pantalla se actualiza sin esperar respuestas. */
  delayReads = 0;
  delayWrites = 0;
  readonly log: string[] = [];
  private functions = new Map<string, FnSignature>();

  private constructor(readonly db: PGlite) {}

  static async create(): Promise<Backend> {
    const db = new PGlite();
    await db.exec(SUPABASE_STUB);
    const dir = path.join(__dirname, '..', '..', 'supabase', 'migrations');
    await db.exec(readMigrations(dir, migrationFiles(dir)));
    for (const u of Object.values(USERS)) await db.query('insert into auth.users values ($1, $2)', [u.id, u.email]);
    const backend = new Backend(db);
    const fns = await db.query<{ name: string; names: string[] | null; types: string[]; ret: string }>(`
      select p.proname as name, p.proargnames as names,
             array(select format_type(t, null) from unnest(p.proargtypes::oid[]) t) as types,
             format_type(p.prorettype, null) as ret
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'`);
    for (const f of fns.rows) backend.functions.set(f.name, { names: f.names ?? [], types: f.types, ret: f.ret });
    return backend;
  }

  /** SQL con la sesión de un usuario (o como anon), igual que la app. */
  async as<T = Record<string, unknown>>(who: UserKey | 'anon', sql: string, params: unknown[] = []): Promise<T[]> {
    const claims: Claims = who === 'anon' ? null : { sub: USERS[who].id, email: USERS[who].email, role: 'authenticated' };
    return this.db.transaction(async (tx) => {
      await this.setRole(tx, claims);
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  private async setRole(tx: Transaction, claims: Claims) {
    await tx.exec(claims ? 'set local role authenticated' : 'set local role anon');
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? {})]);
  }

  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------

  private session(key: UserKey) {
    const u = USERS[key];
    const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      sub: u.id,
      email: u.email,
      role: 'authenticated',
      aud: 'authenticated',
      exp: now() + 3600,
      iat: now(),
      session_id: `s-${key}`,
    })}.firma`;
    return {
      access_token,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now() + 3600,
      refresh_token: `r-${key}`,
      user: this.user(key),
    };
  }

  private user(key: UserKey) {
    const u = USERS[key];
    return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  }

  private keyByEmail(email: string): UserKey | undefined {
    return (Object.keys(USERS) as UserKey[]).find((k) => USERS[k].email === email.toLowerCase());
  }

  private claimsFrom(authorization: string | undefined): Claims {
    const token = authorization?.replace(/^Bearer /i, '') ?? '';
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      return payload.sub ? { sub: payload.sub, email: payload.email, role: 'authenticated' } : null;
    } catch {
      return null;
    }
  }

  private auth(path: string, method: string, url: URL, body: Record<string, unknown>, authorization?: string): Reply {
    if (path === 'otp') return { status: 200, body: {} };
    if (path === 'verify') {
      const key = this.keyByEmail(String(body.email ?? ''));
      return key ? { status: 200, body: this.session(key) } : { status: 400, body: { code: 'otp_expired', msg: 'Código inválido' } };
    }
    if (path === 'token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const key = String(body.refresh_token ?? '').replace(/^r-/, '') as UserKey;
      return USERS[key] ? { status: 200, body: this.session(key) } : { status: 400, body: { msg: 'Sesión vencida' } };
    }
    if (path === 'user') {
      const claims = this.claimsFrom(authorization);
      const key = claims && this.keyByEmail(claims.email);
      return key ? { status: 200, body: this.user(key) } : { status: 401, body: { msg: 'Sin sesión' } };
    }
    if (path === 'logout') return { status: 204 };
    return { status: 404, body: { msg: `auth/${path} no simulado (${method})` } };
  }

  // -------------------------------------------------------------------------
  // REST (PostgREST): lo que usa la app
  // -------------------------------------------------------------------------

  private where(url: URL, params: unknown[]): string {
    const conds: string[] = [];
    for (const [key, raw] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue;
      const dot = raw.indexOf('.');
      const op = raw.slice(0, dot);
      const value = raw.slice(dot + 1);
      const col = ident(key);
      const bind = (v: unknown) => `$${params.push(v)}`;
      if (op === 'is') conds.push(`${col} is ${value === 'null' ? 'null' : value === 'true' ? 'true' : 'false'}`);
      else if (op === 'in') conds.push(`${col} = any(${bind(value.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, '')))})`);
      else {
        const sqlOp = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }[op];
        if (!sqlOp) throw Object.assign(new Error(`Filtro no simulado: ${op}`), { code: 'PGRST100' });
        conds.push(`${col} ${sqlOp} ${bind(value)}`);
      }
    }
    return conds.length ? ` where ${conds.join(' and ')}` : '';
  }

  private columns(url: URL) {
    const select = url.searchParams.get('select') ?? '*';
    return select === '*' ? '*' : select.split(',').map((c) => ident(c.trim())).join(', ');
  }

  private orderLimit(url: URL) {
    let sql = '';
    const order = url.searchParams.get('order');
    if (order) {
      sql += ` order by ${order
        .split(',')
        .map((part) => {
          const [col, ...mods] = part.split('.');
          const dir = mods.includes('desc') ? 'desc' : 'asc';
          const nulls = mods.includes('nullsfirst') ? ' nulls first' : mods.includes('nullslast') ? ' nulls last' : '';
          return `${ident(col)} ${dir}${nulls}`;
        })
        .join(', ')}`;
    }
    const limit = Number(url.searchParams.get('limit'));
    if (limit) sql += ` limit ${Math.floor(limit)}`;
    const offset = Number(url.searchParams.get('offset'));
    if (offset) sql += ` offset ${Math.floor(offset)}`;
    return sql;
  }

  /** Valores JSON → parámetros de Postgres (objetos y listas, como JSON). */
  private value(v: unknown) {
    return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }

  private async rest(method: string, name: string, url: URL, body: unknown, headers: Record<string, string>): Promise<Reply> {
    const claims = this.claimsFrom(headers.authorization);
    const prefer = headers.prefer ?? '';
    const single = (headers.accept ?? '').includes('vnd.pgrst.object');
    const params: unknown[] = [];
    let sql: string;

    if (name.startsWith('rpc/')) {
      const fn = name.slice(4);
      const sig = this.functions.get(fn);
      if (!sig) return { status: 404, body: { code: 'PGRST202', message: `No existe la función ${fn}` } };
      const args = Object.entries((body ?? {}) as Record<string, unknown>).map(([argName, v]) => {
        const i = sig.names.indexOf(argName);
        if (i === -1) throw Object.assign(new Error(`Argumento desconocido: ${argName}`), { code: 'PGRST202' });
        const type = sig.types[i];
        const value =
          v == null
            ? null
            : type.endsWith('[]')
              ? `{${(v as unknown[]).map((x) => `"${String(x).replace(/["\\]/g, '\\$&')}"`).join(',')}}`
              : type === 'jsonb' || type === 'json'
                ? JSON.stringify(v)
                : v;
        return `${ident(argName)} => $${params.push(value)}::${type}`;
      });
      sql =
        sig.ret === 'void'
          ? `select null::json as data from (select public.${ident(fn)}(${args.join(', ')})) x`
          : `select to_json(public.${ident(fn)}(${args.join(', ')})) as data`;
      const rows = await this.run(claims, sql, params);
      return { status: 200, body: rows[0]?.data ?? null };
    }

    const table = `public.${ident(name)}`;
    if (method !== 'GET' && method !== 'HEAD' && this.delayWrites) await sleep(this.delayWrites);
    if (method === 'GET' || method === 'HEAD') {
      if (this.delayReads) await sleep(this.delayReads);
      sql = `select coalesce(json_agg(t), '[]'::json) as data from (select ${this.columns(url)} from ${table}${this.where(url, params)}${this.orderLimit(url)}) t`;
    } else if (method === 'POST') {
      // Una sentencia por fila, cada una con sus parámetros. Con on_conflict (upsert): ignorar o actualizar.
      const conflict = url.searchParams.get('on_conflict');
      const onConflict = conflict
        ? prefer.includes('resolution=ignore-duplicates')
          ? ` on conflict (${conflict.split(',').map((c) => ident(c.trim())).join(', ')}) do nothing`
          : ` on conflict (${conflict.split(',').map((c) => ident(c.trim())).join(', ')}) do update set `
        : '';
      const results: unknown[] = [];
      for (const row of (Array.isArray(body) ? body : [body]) as Record<string, unknown>[]) {
        const p: unknown[] = [];
        const cols = Object.keys(row);
        const update = onConflict.endsWith('set ') ? cols.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ') : '';
        const insert = cols.length
          ? `insert into ${table} (${cols.map(ident).join(', ')}) values (${cols.map((c) => `$${p.push(this.value(row[c]))}`).join(', ')})${onConflict}${update} returning *`
          : `insert into ${table} default values returning *`;
        const r = await this.run(claims, `with t as (${insert}) select coalesce(json_agg(t), '[]'::json) as data from t`, p);
        results.push(...(r[0].data as unknown[]));
      }
      return this.result(results, prefer, single, 201);
    } else if (method === 'PATCH') {
      const row = body as Record<string, unknown>;
      const sets = Object.keys(row).map((c) => `${ident(c)} = $${params.push(this.value(row[c]))}`);
      sql = `with t as (update ${table} set ${sets.join(', ')}${this.where(url, params)} returning *) select coalesce(json_agg(t), '[]'::json) as data from t`;
    } else if (method === 'DELETE') {
      sql = `with t as (delete from ${table}${this.where(url, params)} returning *) select coalesce(json_agg(t), '[]'::json) as data from t`;
    } else {
      return { status: 405, body: { message: `Método ${method} no simulado` } };
    }
    const rows = await this.run(claims, sql, params);
    return this.result(rows[0].data as unknown[], method === 'GET' ? 'return=representation' : prefer, single, 200);
  }

  // -------------------------------------------------------------------------
  // Storage: subir, firmar y borrar, con las políticas reales del bucket (storage.objects + RLS).
  // El contenido de los archivos no se guarda: alcanza con saber que están.
  // -------------------------------------------------------------------------

  /** Lo que se subió (bucket/ruta), para revisarlo en los tests. */
  readonly uploads: string[] = [];

  private async storage(method: string, path: string, body: unknown, headers: Record<string, string>): Promise<Reply> {
    const claims = this.claimsFrom(headers.authorization);
    const sign = /^object\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (sign && method === 'POST') {
      const [, bucket, name] = sign;
      const rows = await this.run(claims, `select to_json(name) as data from storage.objects where bucket_id = $1 and name = $2`, [bucket, decodeURIComponent(name)]);
      if (!rows.length) return { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
      return { status: 200, body: { signedURL: `/object/sign/${bucket}/${name}?token=e2e` } };
    }
    const object = /^object\/([^/]+)\/(.+)$/.exec(path);
    if (object && method === 'POST') {
      const [, bucket, name] = object;
      await this.run(claims, `insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid()) returning id`, [bucket, decodeURIComponent(name)]);
      this.uploads.push(`${bucket}/${decodeURIComponent(name)}`);
      return { status: 200, body: { Id: name, Key: `${bucket}/${decodeURIComponent(name)}` } };
    }
    const remove = /^object\/([^/]+)$/.exec(path);
    if (remove && method === 'DELETE') {
      const prefixes = ((body ?? {}) as { prefixes?: string[] }).prefixes ?? [];
      const rows = await this.run(
        claims,
        `with t as (delete from storage.objects where bucket_id = $1 and name = any($2) returning name) select coalesce(json_agg(t), '[]'::json) as data from t`,
        [remove[1], prefixes],
      );
      return { status: 200, body: rows[0].data };
    }
    return { status: 404, body: { message: `storage/${path} no simulado (${method})` } };
  }

  private result(rows: unknown[], prefer: string, single: boolean, status: number): Reply {
    if (!prefer.includes('return=representation')) return { status: status === 201 ? 201 : 204 };
    if (single) {
      return rows.length === 1
        ? { status, body: rows[0] }
        : { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `${rows.length} rows` } };
    }
    return { status, body: rows };
  }

  private async run(claims: Claims, sql: string, params: unknown[]) {
    return this.db.transaction(async (tx) => {
      await this.setRole(tx, claims);
      return (await tx.query<{ data: unknown }>(sql, params)).rows;
    });
  }

  /** Errores con la misma forma que PostgREST: { code, message, details, hint }. */
  private error(e: unknown, claims: Claims): Reply {
    const err = e as { code?: string; message?: string; detail?: string; hint?: string };
    const code = err.code ?? 'XX000';
    const status =
      code === '42501' ? (claims ? 403 : 401) : code === '23505' || code === '23503' ? 409 : code.startsWith('PGRST2') ? 404 : 400;
    return { status, body: { code, message: err.message ?? 'Error', details: err.detail ?? null, hint: err.hint ?? null } };
  }

  // -------------------------------------------------------------------------
  // Conexión con el navegador
  // -------------------------------------------------------------------------

  /** Intercepta todo lo que la app le pide a Supabase (http://localhost:4173/supabase/…). */
  async attach(page: Page) {
    await page.route(/\/supabase\/(auth|rest|functions|storage)\/v1\//, (route) => this.handle(route));
    // Tiempo real: se aceptan las suscripciones (no llegan cambios: cada test trabaja con una sola pestaña).
    await page.routeWebSocket(/\/supabase\/realtime\/v1\/websocket/, (ws) => {
      ws.onMessage((message) => {
        const [joinRef, ref, topic, event, payload] = JSON.parse(String(message)) as [string | null, string, string, string, Record<string, unknown>];
        const reply = (response: unknown) => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
        if (event === 'phx_join') {
          const config = (payload?.config ?? {}) as { postgres_changes?: Record<string, unknown>[] };
          reply({ postgres_changes: (config.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 })) });
        } else if (event === 'heartbeat' || event === 'phx_leave') {
          reply({});
        }
      });
    });
  }

  private async handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const headers = request.headers();
    const method = request.method();
    const text = request.postData();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    const [, service, path] = /\/supabase\/(auth|rest|functions|storage)\/v1\/(.*)$/.exec(url.pathname) ?? [];
    this.log.push(`${method} ${service}/${path}${url.search}`);
    let reply: Reply;
    try {
      reply =
        service === 'auth'
          ? this.auth(path, method, url, (body ?? {}) as Record<string, unknown>, headers.authorization)
          : service === 'rest'
            ? await this.rest(method, path, url, body, headers)
            : service === 'storage'
              ? await this.storage(method, path, body, headers)
              : { status: 404, body: { message: `${service} no simulado` } };
    } catch (e) {
      reply = this.error(e, this.claimsFrom(headers.authorization));
    }
    await route.fulfill({
      status: reply.status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...reply.headers },
      body: reply.body === undefined ? '' : JSON.stringify(reply.body),
    });
  }
}
