import fs from 'node:fs';
import path from 'node:path';

// Lo mínimo de Supabase para correr las migraciones en PGlite (Postgres en memoria, sin Docker):
// roles anon/authenticated/service_role, auth.uid(), auth.jwt() y storage.
// Lo usan los tests de permisos (npm run db:test) y los de punta a punta (npm run test:e2e).
export const SUPABASE_STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create publication supabase_realtime;
grant usage on schema public, auth, storage to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
grant select on auth.users to authenticated;
grant all on storage.objects to authenticated;
-- Como el proyecto en la nube: las tablas nuevas no quedan expuestas solas; los permisos van en las migraciones.
alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

/** Las migraciones de `dir` en orden, como las aplica `supabase db push`. */
export const migrationFiles = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

export const readMigrations = (dir, files) => files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
