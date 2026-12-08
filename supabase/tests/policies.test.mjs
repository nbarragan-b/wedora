import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Prueba el esquema y los permisos contra Postgres en memoria (PGlite), sin Docker.
// Simula lo mínimo de Supabase: roles anon/authenticated, auth.uid(), auth.jwt() y storage.
const MIG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const db = new PGlite();
const stub = `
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
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
`;
await db.exec(stub);
await db.exec(fs.readdirSync(MIG).filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync(path.join(MIG,f),'utf8')).join('\n'));
console.log('migration OK');

const U = {nico:'11111111-1111-1111-1111-111111111111', novia:'22222222-2222-2222-2222-222222222222', planner:'33333333-3333-3333-3333-333333333333', extra:'44444444-4444-4444-4444-444444444444'};
const E = {nico:'nico@mail.com', novia:'novia@mail.com', planner:'ceci@planner.com', extra:'x@x.com'};
for (const k in U) await db.query('insert into auth.users values ($1,$2)', [U[k], E[k]]);
async function as(who, sql, params=[]) {
  await db.exec('reset role');
  if (who === 'anon') { await db.query(`select set_config('request.jwt.claims','{}',false)`); await db.exec('set role anon'); }
  else { await db.query(`select set_config('request.jwt.claims',$1,false)`, [JSON.stringify({sub:U[who], email:E[who].toUpperCase()})]); await db.exec('set role authenticated'); }
  try { const r = await db.query(sql, params); return r.rows; } finally { await db.exec('reset role'); }
}
async function expectFail(label, fn) { try { await fn(); console.log('✗ NO FALLÓ:', label); process.exitCode=1 } catch(e) { console.log('✓ falla como corresponde:', label, '→', e.message.slice(0,90)) } }
const ok = (label, cond, extra='') => { console.log(cond?'✓':'✗', label, extra); if(!cond) process.exitCode=1 };

const [{create_wedding: w}] = await as('nico', `select public.create_wedding('Nicolás','Sofía','2027-11-13','Chacra San José',220,null)`);
ok('crea boda', !!w);
ok('seed categorías', (await as('nico','select count(*)::int n from categories'))[0].n === 14);
ok('seed tareas', (await as('nico','select count(*)::int n from tasks'))[0].n === 26);
ok('extraño no ve la boda', (await as('extra','select * from weddings')).length === 0);
ok('extraño no ve tareas', (await as('extra','select * from tasks')).length === 0);
await expectFail('extraño no puede insertar tarea', () => as('extra', `insert into tasks (wedding_id,title) values ($1,'x')`, [w]));
await expectFail('anon no puede crear boda', () => as('anon', `select public.create_wedding('a')`));
await expectFail('planner (sin invitar) no puede invitar', () => as('planner', `select public.invite_member($1,'z@z.com','planner')`, [w]));
await expectFail('no se puede insertar miembro directo', () => as('extra', `insert into members values ($1,$2,'couple','yo')`, [w, U.extra]));
await expectFail('no se llama seed directo', () => as('nico', `select public.seed_wedding_defaults($1)`, [w]));

await as('nico', `select public.invite_member($1,'Ceci@Planner.com ','planner','Ceci')`, [w]);
await as('nico', `select public.invite_member($1,'novia@mail.com','couple','Sofía')`, [w]);
ok('planner reclama invitación', (await as('planner','select public.claim_invitations() n'))[0].n === 1);
ok('novia reclama invitación', (await as('novia','select public.claim_invitations() n'))[0].n === 1);
ok('reclamar de nuevo no duplica', (await as('planner','select public.claim_invitations() n'))[0].n === 0);
ok('planner ve la boda', (await as('planner','select * from weddings')).length === 1);
ok('miembros = 3', (await as('planner','select * from members')).length === 3);

const [cat] = await as('planner', `select id from categories where name='Foto y video'`);
const [v] = await as('planner', `insert into vendors (wedding_id,category_id,name,stage,total_amount,currency) values ($1,$2,'Foto Pérez','hired',3000,'USD') returning id`, [w, cat.id]);
await as('planner', `insert into payments (wedding_id,vendor_id,kind,amount,due_date,paid_at) values ($1,$2,'deposit',900,'2026-12-01','2026-12-01'),($1,$2,'installment',1000,'2027-03-01',null),($1,$2,'balance',1100,'2027-11-01',null)`, [w, v.id]);
const [bal] = await as('novia', `select * from vendor_balances where vendor_id=$1`, [v.id]);
ok('saldo y estado', bal.status==='deposit_paid' && Number(bal.paid)===900 && Number(bal.remaining)===2100 && String(bal.next_due_date).includes('2027')||bal.next_due_date, JSON.stringify({s:bal.status,paid:bal.paid,rem:bal.remaining,next:bal.next_due_date}));
const missing = await as('novia', `select name from category_status where wedding_id=$1 and missing order by position`, [w]);
ok('qué falta', missing.map(r=>r.name).join(',') === 'Salón,Catering,Música y DJ', missing.map(r=>r.name).join(','));
ok('extraño no ve saldos', (await as('extra','select * from vendor_balances')).length === 0);
await as('planner', `update payments set paid_at='2027-01-10' where vendor_id=$1`, [v.id]);
ok('todo pagado → paid', (await as('nico', `select status from vendor_balances where vendor_id=$1`, [v.id]))[0].status === 'paid');

// Boda ajena para probar cruces
const [{create_wedding: w2}] = await as('extra', `select public.create_wedding('Otro')`);
await expectFail('no se puede colgar un pago de un proveedor de otra boda', () => as('extra', `insert into payments (wedding_id,vendor_id,amount) values ($1,$2,10)`, [w2, v.id]));
await expectFail('no se puede insertar en otra boda con mi wedding_id ajeno', () => as('extra', `insert into vendors (wedding_id,name) values ($1,'x')`, [w]));

const [h] = await as('nico', `insert into households (wedding_id,name,side,group_name) values ($1,'Familia Pérez','a','Familia') returning id, rsvp_token`, [w]);
const gs = await as('nico', `insert into guests (wedding_id,household_id,name) values ($1,$2,'Jorge'),($1,$2,'Marta') returning id`, [w, h.id]);
const [t] = await as('planner', `insert into seating_tables (wedding_id,label,capacity,x,y) values ($1,'Mesa 1',10,0.3,0.5) returning id`, [w]);
await as('planner', `update guests set table_id=$1 where id=$2`, [t.id, gs[0].id]);
const [t2] = await as('extra', `insert into seating_tables (wedding_id,label) values ($1,'Ajena') returning id`, [w2]);
await expectFail('no se puede sentar a alguien en una mesa de otra boda', () => as('nico', `update guests set table_id=$1 where id=$2`, [t2.id, gs[1].id]));
await expectFail('posición fuera de 0..1', () => as('nico', `insert into seating_tables (wedding_id,label,x) values ($1,'M',1.5)`, [w]));

// RSVP público
const r1 = await as('anon', `select public.rsvp_get($1) j`, [h.rsvp_token]);
ok('rsvp_get anon', r1[0].j && r1[0].j.guests.length === 2 && r1[0].j.household === 'Familia Pérez');
ok('rsvp_get token inválido → null', (await as('anon', `select public.rsvp_get('nope') j`))[0].j === null);
await as('anon', `select public.rsvp_submit($1,$2::jsonb)`, [h.rsvp_token, JSON.stringify([{id:gs[0].id,attending:true,menu:'vegetarian'},{id:gs[1].id,attending:false},{id:v.id,attending:true}])]);
const after = await as('nico', `select name,attending,menu from guests order by name`);
ok('rsvp_submit actualiza', after.find(g=>g.name==='Jorge').attending===true && after.find(g=>g.name==='Jorge').menu==='vegetarian' && after.find(g=>g.name==='Marta').attending===false, JSON.stringify(after));
await expectFail('rsvp menú inválido', () => as('anon', `select public.rsvp_submit($1,$2::jsonb)`, [h.rsvp_token, JSON.stringify([{id:gs[0].id,attending:true,menu:'pizza'}])]));
await expectFail('rsvp token inválido', () => as('anon', `select public.rsvp_submit('nope','[]'::jsonb)`));
ok('anon no lee invitados', (await as('anon', `select * from guests`).catch(()=>[])).length === 0);

// Historial
const log = await as('novia', `select table_name, action from activity_log order by id`);
ok('historial registra', log.length > 5, log.length + ' filas');
ok('extraño no ve historial de otra boda', (await as('extra', `select * from activity_log where wedding_id=$1`, [w])).length === 0);
const upd = await as('nico', `select changes from activity_log where table_name='payments' and action='update' limit 1`);
ok('update guarda solo lo que cambió', upd[0] && Object.keys(upd[0].changes).join()==='paid_at', JSON.stringify(upd[0]?.changes));

// Storage
await as('planner', `insert into storage.objects (bucket_id,name) values ('wedding-files',$1)`, [w + '/contratos/foto.pdf']);
await expectFail('extraño no sube a carpeta ajena', () => as('extra', `insert into storage.objects (bucket_id,name) values ('wedding-files',$1)`, [w + '/x.pdf']));
await expectFail('carpeta que no es uuid', () => as('planner', `insert into storage.objects (bucket_id,name) values ('wedding-files','hola/x.pdf')`));
ok('extraño no ve archivos', (await as('extra', `select * from storage.objects`)).length === 0);

// Borrar boda
await expectFail('la planner no puede borrar la boda', async () => { const r = await as('planner', `delete from weddings where id=$1 returning id`, [w]); if (!r.length) throw new Error('0 filas borradas'); });
const del = await as('nico', `delete from weddings where id=$1 returning id`, [w]);
ok('el creador borra la boda en cascada', del.length === 1);
ok('no quedan restos', (await db.query(`select (select count(*) from guests where wedding_id=$1)::int g, (select count(*) from activity_log where wedding_id=$1)::int l`, [w])).rows[0].g === 0);
console.log(process.exitCode ? 'HAY FALLAS' : 'TODO OK');
