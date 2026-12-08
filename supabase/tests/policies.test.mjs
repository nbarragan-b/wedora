import { PGlite } from '@electric-sql/pglite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { migrationFiles, readMigrations, SUPABASE_STUB } from './supabase-stub.mjs';

// Prueba el esquema y los permisos contra Postgres en memoria (PGlite), sin Docker.
// Simula lo mínimo de Supabase: roles anon/authenticated, auth.uid(), auth.jwt() y storage.
const db = new PGlite();
await db.exec(SUPABASE_STUB);
const MIG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const migrations = migrationFiles(MIG);
const migrate = (files) => db.exec(readMigrations(MIG, files));
const VAT = migrations.findIndex(f => f.endsWith('_vat.sql'));
const SUGGESTIONS = migrations.findIndex(f => f.endsWith('_task_suggestions.sql'));
const viejo = {sub:'99999999-9999-9999-9999-999999999999', email:'viejo@mail.com'};
async function asClaims(claims, sql, params=[]) {
  await db.query(`select set_config('request.jwt.claims',$1,false)`, [JSON.stringify(claims)]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}

// Hasta la migración del IVA, después datos "de antes": así se prueba que no cambia ningún total.
await migrate(migrations.slice(0, VAT));
await db.query(`insert into auth.users values ($1,$2)`, [viejo.sub, viejo.email]);
const oldWedding = (await db.query(`insert into weddings (partner_a_name,created_by) values ('Boda de antes',$1) returning id`, [viejo.sub])).rows[0].id;
await db.query(`insert into vendors (wedding_id,name,stage,total_amount,currency) values ($1,'Viejo con total','hired',1234.56,'USD'),($1,'Viejo sin total','quoting',null,'UYU')`, [oldWedding]);

// Hasta las sugerencias de tareas: una boda creada antes, con las 26 tareas sembradas y algunas tocadas.
await migrate(migrations.slice(VAT, SUGGESTIONS));
const [{create_wedding: seeded}] = await asClaims(viejo, `select public.create_wedding('Ana','Pablo')`);
const touch = (sql, title) => asClaims(viejo, `${sql} where wedding_id=$1 and title=$2`, [seeded, title]);
await touch(`update tasks set done_at=now()`, 'Fijar la fecha');                         // la marcaron
await touch(`update tasks set notes='Con la abuela'`, 'Reservar el salón');              // le pusieron notas
await touch(`update tasks set due_date='2027-03-01'`, 'Contratar foto y video');         // le pusieron fecha
await touch(`update tasks set assignee='a'`, 'Elegir el vestuario');                     // la editaron
await touch(`update tasks set title='Mandar el save the date por WhatsApp'`, 'Mandar el save the date');
await asClaims(viejo, `insert into tasks (wedding_id,title,stage) values ($1,'Encargar las alianzas','6m'),($1,'Comprar los zapatos','6m')`, [seeded]);
// Un cambio hecho por una migración (sin autor en el historial) no cuenta como "tocada".
await db.query(`select set_config('request.jwt.claims','',false)`);
await db.query(`update tasks set assignee=null where wedding_id=$1 and title='Contratar DJ, sonido e iluminación'`, [seeded]);
await migrate(migrations.slice(SUGGESTIONS));
console.log('migration OK');
const seededTasks = (await db.query(`select title, suggestion_key from tasks where wedding_id=$1 order by title`, [seeded])).rows;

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
ok('una boda nueva arranca sin tareas (los rubros sí)', (await as('nico','select count(*)::int n from tasks where wedding_id=$1', [w]))[0].n === 0);
ok('la migración borra solo las tareas sembradas que nadie tocó', JSON.stringify(seededTasks) === JSON.stringify([
  {title:'Comprar los zapatos', suggestion_key:null},
  {title:'Contratar foto y video', suggestion_key:'hire-photo-video'},
  {title:'Elegir el vestuario', suggestion_key:'outfits'},
  {title:'Encargar las alianzas', suggestion_key:'rings'},
  {title:'Fijar la fecha', suggestion_key:'set-date'},
  {title:'Mandar el save the date por WhatsApp', suggestion_key:null},
  {title:'Reservar el salón', suggestion_key:'book-venue'},
]), JSON.stringify(seededTasks));
ok('el borrado de la migración no ensucia el historial', (await db.query(`select count(*)::int n from activity_log where wedding_id=$1 and action='delete'`, [seeded])).rows[0].n === 0);
await as('nico', `insert into tasks (wedding_id,title) values ($1,'Probar el menú')`, [w]);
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
ok('saldo y estado (señado = Reservado)', bal.status==='hired' && Number(bal.paid)===900 && Number(bal.remaining)===2100 && !!bal.next_due_date, JSON.stringify({s:bal.status,paid:bal.paid,rem:bal.remaining,next:bal.next_due_date}));
const missing = await as('novia', `select name from category_status where wedding_id=$1 and missing order by position`, [w]);
ok('qué falta', missing.map(r=>r.name).join(',') === 'Salón,Catering,Música y DJ', missing.map(r=>r.name).join(','));
ok('extraño no ve saldos', (await as('extra','select * from vendor_balances')).length === 0);
await as('planner', `update payments set paid_at='2027-01-10' where vendor_id=$1`, [v.id]);
ok('todo pagado → paid', (await as('nico', `select status from vendor_balances where vendor_id=$1`, [v.id]))[0].status === 'paid');

// Rubros: qué falta depende de lo que marca cada boda
const rubros = async () => Object.fromEntries((await as('nico', `select * from category_status where wedding_id=$1`, [w])).map(r => [r.name, r]));
const catId = async (name) => (await as('nico', `select id from categories where wedding_id=$1 and name=$2`, [w, name]))[0].id;
let rs = await rubros();
ok('rubro con contratado → resolved', rs['Foto y video'].resolved === true && rs['Foto y video'].missing === false);
ok('rubro que hace falta sin contratado → missing', rs['Salón'].missing === true && rs['Salón'].resolved === false);
ok('rubro opcional sin contratado no falta', rs['Bebida'].missing === false && rs['Bebida'].need === 'optional');
await as('nico', `insert into vendors (wedding_id,category_id,name,stage) values ($1,$2,'Salón Sur','quoting')`, [w, await catId('Salón')]);
rs = await rubros();
ok('cotizando no resuelve el rubro', rs['Salón'].missing === true && Number(rs['Salón'].quoting_count) === 1);
await as('novia', `update categories set need='not_needed' where id=$1`, [await catId('Música y DJ')]);
ok('"no lo necesitamos" lo saca de qué falta', (await rubros())['Música y DJ'].missing === false);
const [own] = await as('planner', `insert into vendors (wedding_id,category_id,name,kind,stage,total_amount,currency) values ($1,$2,'Lo resolvemos nosotros','own','hired',800,'USD') returning kind`, [w, await catId('Catering')]);
rs = await rubros();
ok('gasto propio (kind = own) resuelve el rubro', own.kind === 'own' && rs['Catering'].resolved === true && rs['Catering'].missing === false);
ok('comprometido del rubro', Number(rs['Catering'].committed) === 800, rs['Catering'].committed);
await as('planner', `insert into vendors (wedding_id,category_id,name,stage,total_amount,currency) values ($1,$2,'Mozos','hired',40000,'UYU')`, [w, await catId('Catering')]);
ok('sin tipo de cambio, el comprometido mezclado es null', (await rubros())['Catering'].committed === null);
await as('nico', `update weddings set usd_rate=40 where id=$1`, [w]);
ok('con tipo de cambio, suma en la moneda de la boda', Number((await rubros())['Catering'].committed) === 1800, (await rubros())['Catering'].committed);
await expectFail('kind inválido', () => as('nico', `insert into vendors (wedding_id,name,kind) values ($1,'x','otro')`, [w]));
await as('planner', `insert into categories (wedding_id,name,need,position) values ($1,'Fotomatón','needed',15)`, [w]);
ok('rubro nuevo creado por un miembro', (await rubros())['Fotomatón']?.missing === true);
await expectFail('extraño no puede crear rubros', () => as('extra', `insert into categories (wedding_id,name) values ($1,'Cotillón')`, [w]));
await expectFail('need inválido', async () => as('nico', `update categories set need='quizas' where id=$1`, [await catId('Bebida')]));
await expectFail('no se borra un rubro con proveedores', async () => as('nico', `delete from categories where id=$1`, [await catId('Foto y video')]));
const deleted = await as('nico', `delete from categories where id=$1 returning id`, [await catId('Fotomatón')]);
ok('se borra un rubro sin proveedores', deleted.length === 1);

// Proveedor que cotizaba y recibe un pago ya pagado → pasa solo a contratado
const [dj] = await as('novia', `insert into vendors (wedding_id,name,stage,total_amount) values ($1,'DJ Rulo','quoting',1000) returning id`, [w]);
await as('novia', `insert into payments (wedding_id,vendor_id,amount,due_date) values ($1,$2,300,'2027-01-01')`, [w, dj.id]);
ok('pago pendiente no cambia la etapa', (await as('nico', `select stage from vendors where id=$1`, [dj.id]))[0].stage === 'quoting');
await as('novia', `insert into payments (wedding_id,vendor_id,amount,paid_at) values ($1,$2,300,'2026-12-05')`, [w, dj.id]);
ok('pago pagado en proveedor cotizando → hired', (await as('nico', `select stage from vendors where id=$1`, [dj.id]))[0].stage === 'hired');
ok('señado se muestra como Reservado', (await as('nico', `select status from vendor_balances where vendor_id=$1`, [dj.id]))[0].status === 'hired');

// Responsables de tareas: nombre 1, nombre 2, planner o nadie
await expectFail('responsable "couple" ya no existe', () => as('nico', `insert into tasks (wedding_id,title,assignee) values ($1,'x','couple')`, [w]));
ok('tarea sin asignar', (await as('nico', `insert into tasks (wedding_id,title) values ($1,'Probar menú') returning assignee`, [w]))[0].assignee === null);

// Sugerencias de tareas
const addSuggestion = (who, key) => as(who, `insert into tasks (wedding_id,title,stage,suggestion_key) values ($1,'Fijar la fecha','12m',$2) on conflict (wedding_id,suggestion_key) do nothing returning id`, [w, key]);
ok('agregar una sugerencia', (await addSuggestion('nico', 'set-date')).length === 1);
ok('la misma sugerencia dos veces no duplica (la segunda se ignora)', (await addSuggestion('novia', 'set-date')).length === 0 && (await as('nico', `select count(*)::int n from tasks where wedding_id=$1 and suggestion_key='set-date'`, [w]))[0].n === 1);
await expectFail('dos tareas con la misma sugerencia', () => as('nico', `insert into tasks (wedding_id,title,suggestion_key) values ($1,'x','set-date')`, [w]));
ok('las tareas propias no tienen sugerencia y no chocan', (await as('nico', `insert into tasks (wedding_id,title) values ($1,'Propia 1'),($1,'Propia 2') returning suggestion_key`, [w])).every(r => r.suggestion_key === null));
await as('novia', `insert into dismissed_suggestions (wedding_id,key) values ($1,'book-venue')`, [w]);
ok('un miembro descarta y otro lo ve', (await as('planner', `select key from dismissed_suggestions where wedding_id=$1`, [w])).map(r=>r.key).join() === 'book-venue');
ok('un extraño no ve las descartadas', (await as('extra', `select * from dismissed_suggestions`)).length === 0);
await expectFail('un extraño no descarta en una boda ajena', () => as('extra', `insert into dismissed_suggestions (wedding_id,key) values ($1,'rings')`, [w]));
ok('un extraño no recupera en una boda ajena', (await as('extra', `delete from dismissed_suggestions where wedding_id=$1 returning key`, [w])).length === 0);
await expectFail('anon no lee las descartadas', () => as('anon', `select * from dismissed_suggestions`));
ok('recuperar una descartada', (await as('nico', `delete from dismissed_suggestions where wedding_id=$1 and key='book-venue' returning key`, [w])).length === 1);

// Tipo de cambio
async function asService(sql, params=[]) { await db.exec('set role service_role'); try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); } }
await expectFail('cotización fuera de rango (20..80) no se guarda', () => asService(`insert into exchange_rates (date,source,buy,sell) values ('2026-12-01','BROU',100,101)`));
await expectFail('un miembro no puede escribir cotizaciones', () => as('nico', `insert into exchange_rates (date,source,buy,sell) values ('2026-12-01','BROU',40,41)`));
await asService(`insert into exchange_rates (date,source,buy,sell) values ('2026-12-01','BROU',40,42),('2026-12-01','BCU',41,41)`);
ok('miembros leen la cotización', (await as('novia', `select * from exchange_rates`)).length === 2);
ok('anon no lee la cotización', (await as('anon', `select * from exchange_rates`).catch(()=>[])).length === 0);
const rate = async () => Number((await as('nico', `select public.wedding_usd_rate($1) r`, [w]))[0].r);
ok('automático: venta BROU', await rate() === 42);
await as('nico', `update weddings set fx_side='buy' where id=$1`, [w]);
ok('automático: compra BROU', await rate() === 40);
await as('nico', `update weddings set fx_ebrou=true where id=$1`, [w]);
ok('eBROU sin dato → ventanilla', await rate() === 40);
await as('nico', `update weddings set fx_side='sell', fx_ebrou=false, fx_mode='manual', usd_rate=39 where id=$1`, [w]);
ok('manual: usa usd_rate', await rate() === 39);
await as('nico', `update weddings set fx_mode='auto' where id=$1`, [w]);
const [flores] = await as('novia', `insert into vendors (wedding_id,name,stage,total_amount,currency) values ($1,'Flores','hired',84000,'UYU') returning id`, [w]);
const [p1] = await as('novia', `insert into payments (wedding_id,vendor_id,amount,paid_at) values ($1,$2,21000,'2026-12-05') returning id, fx_rate`, [w, flores.id]);
ok('al marcar pagado guarda la cotización del día', Number(p1.fx_rate) === 42, p1.fx_rate);
await as('novia', `update payments set fx_rate=40 where id=$1`, [p1.id]);
const [fb] = await as('nico', `select paid_converted, remaining_converted from vendor_balances where vendor_id=$1`, [flores.id]);
ok('pagado se convierte con su fx_rate y lo pendiente con el de hoy', Number(fb.paid_converted) === 525 && Number(fb.remaining_converted) === 1500, JSON.stringify(fb));
await as('novia', `update payments set paid_at=null where id=$1`, [p1.id]);
ok('al desmarcar, se borra el fx_rate', (await as('nico', `select fx_rate from payments where id=$1`, [p1.id]))[0].fx_rate === null);
const [p2] = await as('novia', `insert into payments (wedding_id,vendor_id,amount,paid_at) values ($1,$2,100,'2026-11-01') returning fx_rate`, [w, flores.id]);
ok('pago anterior a toda cotización → tipo de cambio manual de respaldo', Number(p2.fx_rate) === 39, p2.fx_rate);
await expectFail('fx_rate negativo', () => as('novia', `update payments set fx_rate=-1 where vendor_id=$1`, [flores.id]));

// IVA
const oldVendors = (await db.query(`select name, quoted_amount, vat_mode, total_amount from vendors where wedding_id=$1 order by name`, [oldWedding])).rows;
ok('la migración del IVA no cambia ningún total', Number(oldVendors[0].total_amount) === 1234.56 && Number(oldVendors[0].quoted_amount) === 1234.56 && oldVendors[0].vat_mode === 'included' && oldVendors[1].total_amount === null && oldVendors[1].quoted_amount === null, JSON.stringify(oldVendors));
const conIva = async (quoted, mode, rate) => (await as('nico', `insert into vendors (wedding_id,name,quoted_amount,vat_mode,vat_rate) values ($1,'Con IVA',$2,$3,$4) returning id, total_amount`, [w, quoted, mode, rate]))[0];
ok('+ IVA 22%', Number((await conIva(3000,'plus',22)).total_amount) === 3660);
ok('+ IVA 10%', Number((await conIva(1000,'plus',10)).total_amount) === 1100);
ok('redondeo: 1.234,56 + 22% = 1.506,16', Number((await conIva(1234.56,'plus',22)).total_amount) === 1506.16);
ok('IVA ya incluido', Number((await conIva(3000,'included',22)).total_amount) === 3000);
ok('no cobra IVA', Number((await conIva(3000,'none',22)).total_amount) === 3000);
await expectFail('tasa de IVA distinta de 10 o 22', () => conIva(1000,'plus',15));
await expectFail('modo de IVA inválido', () => conIva(1000,'mas',22));
const [trampa] = await as('nico', `insert into vendors (wedding_id,name,quoted_amount,vat_mode,total_amount) values ($1,'Trampa',1000,'plus',5) returning total_amount`, [w]);
ok('el total no se fija a mano: siempre se calcula', Number(trampa.total_amount) === 1220, trampa.total_amount);
const iva = await conIva(3000,'plus',22);
await as('nico', `update vendors set vat_mode='included' where id=$1`, [iva.id]);
ok('al cambiar a "ya incluido", el total se recalcula', Number((await as('nico', `select total_amount from vendors where id=$1`, [iva.id]))[0].total_amount) === 3000);
await as('nico', `update vendors set vat_mode='plus', vat_rate=10, quoted_amount=2000 where id=$1`, [iva.id]);
ok('al cambiar precio y tasa, el total se recalcula', Number((await as('nico', `select total_amount from vendors where id=$1`, [iva.id]))[0].total_amount) === 2200);
await as('nico', `update vendors set total_amount=2500 where id=$1`, [iva.id]);
const legacy = (await as('nico', `select quoted_amount, vat_mode, total_amount from vendors where id=$1`, [iva.id]))[0];
ok('una versión vieja de la app que manda solo el total sigue funcionando', Number(legacy.total_amount) === 2500 && Number(legacy.quoted_amount) === 2500 && legacy.vat_mode === 'included', JSON.stringify(legacy));
const [dj2] = await as('nico', `insert into vendors (wedding_id,name,stage,quoted_amount,vat_mode,vat_rate) values ($1,'DJ + IVA','hired',3000,'plus',22) returning id`, [w]);
await as('nico', `insert into payments (wedding_id,vendor_id,amount,paid_at) values ($1,$2,1000,'2026-12-01')`, [w, dj2.id]);
const bIva = (await as('nico', `select total, remaining from vendor_balances where vendor_id=$1`, [dj2.id]))[0];
ok('vendor_balances.remaining usa el total con IVA', Number(bIva.total) === 3660 && Number(bIva.remaining) === 2660, JSON.stringify(bIva));

// Protecciones
await expectFail('no se cambia la moneda de un proveedor con pagos', () => as('nico', `update vendors set currency='USD' where id=$1`, [flores.id]));
const [sinPagos] = await as('nico', `insert into vendors (wedding_id,name,currency) values ($1,'Cotillón','UYU') returning id, updated_at`, [w]);
ok('sin pagos, la moneda se puede cambiar', (await as('nico', `update vendors set currency='USD' where id=$1 returning currency`, [sinPagos.id]))[0].currency === 'USD');
ok('edición simultánea: con el updated_at viejo no se pisa', (await as('novia', `update vendors set name='Pisado' where id=$1 and updated_at=$2 returning id`, [sinPagos.id, sinPagos.updated_at])).length === 0);
const [cat1] = await as('nico', `select id, updated_at from categories where wedding_id=$1 and name='Bebida'`, [w]);
await as('planner', `update categories set name='Bebidas' where id=$1`, [cat1.id]);
ok('los rubros también tienen updated_at', (await as('nico', `update categories set name='Bebida' where id=$1 and updated_at=$2 returning id`, [cat1.id, cat1.updated_at])).length === 0);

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
const get = async (token) => (await as('anon', `select public.rsvp_get($1) j`, [token]))[0].j;
const submit = (token, answers, version) => as('anon', `select public.rsvp_submit($1,$2::jsonb,$3) v`, [token, JSON.stringify(answers), version]);
const r1 = await get(h.rsvp_token);
ok('rsvp_get anon', r1 && r1.guests.length === 2 && r1.household === 'Familia Pérez' && !!r1.version && r1.closed === false);
ok('rsvp_get token inválido → null', (await get('nope')) === null);
await as('planner', `update guests set attending=true where id=$1`, [gs[1].id]);
const byTeam = (await as('nico', `select attending_source, attending_updated_by from guests where id=$1`, [gs[1].id]))[0];
ok('lo cargado desde la app queda como del equipo', byTeam.attending_source === 'team' && byTeam.attending_updated_by === U.planner);
const answers = [{id:gs[0].id,attending:true,menu:'vegetarian'},{id:gs[1].id,attending:false,menu:'standard',dietary_notes:'Celíaca'}];
await expectFail('rsvp con un id de otra familia (proveedor)', () => submit(h.rsvp_token, [...answers, {id:v.id,attending:true}], r1.version));
const [h2] = await as('nico', `insert into households (wedding_id,name,side) values ($1,'Familia Gómez','b') returning id, rsvp_token`, [w]);
const [otro] = await as('nico', `insert into guests (wedding_id,household_id,name) values ($1,$2,'Pedro') returning id`, [w, h2.id]);
await expectFail('rsvp con una persona de otra familia', () => submit(h.rsvp_token, [...answers, {id:otro.id,attending:true}], r1.version));
await expectFail('rsvp con una persona sin responder', () => submit(h.rsvp_token, [answers[0], {id:gs[1].id,attending:null}], r1.version));
await expectFail('rsvp sin una de las personas', () => submit(h.rsvp_token, [answers[0]], r1.version));
await expectFail('rsvp con la misma persona dos veces', () => submit(h.rsvp_token, [answers[0], answers[0]], r1.version));
await expectFail('rsvp menú inválido', () => submit(h.rsvp_token, [{...answers[0], menu:'pizza'}, answers[1]], r1.version));
await expectFail('rsvp notas de más de 300 caracteres', () => submit(h.rsvp_token, [{...answers[0], dietary_notes:'x'.repeat(301)}, answers[1]], r1.version));
await expectFail('rsvp token inválido', () => submit('nope', [], r1.version));
const [{v: v2}] = await submit(h.rsvp_token, answers, r1.version);
const after = await as('nico', `select name,attending,menu,attending_source from guests where household_id=$1 order by name`, [h.id]);
ok('rsvp_submit actualiza', after.find(g=>g.name==='Jorge').attending===true && after.find(g=>g.name==='Jorge').menu==='vegetarian' && after.find(g=>g.name==='Marta').attending===false, JSON.stringify(after));
ok('lo que responde la familia queda como "por link"', after.every(g => g.attending_source === 'guest'));
ok('cambiar algo ya respondido deja el aviso', !!(await as('nico', `select rsvp_changed_at from households where id=$1`, [h.id]))[0].rsvp_changed_at);
await expectFail('rsvp con la versión vieja (otro de la familia respondió)', () => submit(h.rsvp_token, answers, r1.version));
const [{v: v3}] = await submit(h.rsvp_token, answers, (await get(h.rsvp_token)).version);
ok('enviar dos veces con la versión nueva funciona', !!v3 && v3 !== v2);
const hist = await as('novia', `select answers from rsvp_responses where household_id=$1 order by created_at`, [h.id]);
ok('historial de respuestas (una fila por envío)', hist.length === 2 && hist[0].answers[0].name === 'Jorge', hist.length);
ok('anon no lee el historial', (await as('anon', `select * from rsvp_responses`).catch(()=>[])).length === 0);
await expectFail('nadie escribe el historial a mano', () => as('nico', `insert into rsvp_responses (wedding_id,household_id,answers) values ($1,$2,'[]')`, [w, h.id]));
await as('nico', `update households set rsvp_changed_at=null where id=$1`, [h.id]);
await as('nico', `update weddings set rsvp_deadline=(now() at time zone 'America/Montevideo')::date - 1 where id=$1`, [w]);
ok('rsvp_get avisa que cerró', (await get(h.rsvp_token)).closed === true);
await expectFail('rsvp pasada la fecha límite', async () => submit(h.rsvp_token, answers, (await get(h.rsvp_token)).version));
await as('planner', `update guests set attending=false where id=$1`, [gs[0].id]);
ok('pasada la fecha, el equipo sigue editando', (await as('nico', `select attending from guests where id=$1`, [gs[0].id]))[0].attending === false);
await as('nico', `update weddings set rsvp_deadline=null where id=$1`, [w]);
await db.query(`insert into rsvp_responses (wedding_id,household_id,answers) select $1,$2,'[]' from generate_series(1,18)`, [w, h.id]);
await expectFail('límite de 20 envíos por hora', async () => submit(h.rsvp_token, answers, (await get(h.rsvp_token)).version));
ok('anon no lee invitados', (await as('anon', `select * from guests`).catch(()=>[])).length === 0);

// Invitados de cada uno
const sideTotals = async () => Object.fromEntries((await as('nico', `select side, listed::int, confirmed::int, declined::int from guest_side_totals where wedding_id=$1`, [w])).map(r => [r.side, r]));
const zero = { listed: 0, confirmed: 0, declined: 0 };
await expectFail('"De parte de" es obligatorio', () => as('nico', `insert into households (wedding_id,name) values ($1,'Sin lado')`, [w]));
const [{n: added}] = await as('planner', `select public.add_households($1,'b','Amigos facultad',$2::jsonb) n`, [w, JSON.stringify([{name:'Los Rodríguez', people:['Ana','Luis']},{name:'Carla Méndez', people:[]}])]);
ok('pegar una lista crea las invitaciones con sus personas', added === 2 && (await as('nico', `select count(*)::int c from guests g join households h on h.id=g.household_id where h.wedding_id=$1 and h.group_name='Amigos facultad'`, [w]))[0].c === 3);
const [rod] = await as('nico', `select id, created_by, updated_at, side from households where wedding_id=$1 and name='Los Rodríguez'`, [w]);
ok('"Cargado por" es quien la cargó, aparte del lado', rod.created_by === U.planner && rod.side === 'b');
await expectFail('un extraño no agrega invitaciones a otra boda', () => as('extra', `select public.add_households($1,'a',null,'[{"name":"x"}]'::jsonb)`, [w]));
const tot0 = await sideTotals();
await as('nico', `update guests set attending=false where household_id=$1 and name='Luis'`, [rod.id]);
await as('nico', `update guests set attending=true where household_id=$1 and name='Ana'`, [rod.id]);
const tot1 = await sideTotals();
ok('totales por lado: el que no viene sale de la lista', tot1.b.listed === tot0.b.listed - 1 && tot1.b.declined === (tot0.b.declined ?? 0) + 1 && tot1.b.confirmed === (tot0.b.confirmed ?? 0) + 1, JSON.stringify({antes: tot0.b, despues: tot1.b}));
const rodGuests = await as('nico', `select id, name, updated_at from guests where household_id=$1 order by position`, [rod.id]);
const people = rodGuests.map(g => ({ id: g.id, name: g.name, is_child: false, updated_at: g.updated_at }));
const [rodNow] = await as('nico', `select updated_at from households where id=$1`, [rod.id]);
await as('novia', `select public.save_household($1,$2,'Los Rodríguez','a','Amigos facultad',$3::jsonb,$4)`, [rod.id, rodNow.updated_at, JSON.stringify(people), []]);
const tot2 = await sideTotals();
const a1 = tot1.a ?? zero, a2 = tot2.a ?? zero;
ok('un miembro edita el lado y los totales cuentan bien a los que no vienen', a2.listed === a1.listed + 1 && a2.confirmed === a1.confirmed + 1 && a2.declined === a1.declined + 1 && tot2.b.listed === tot1.b.listed - 1 && tot2.b.declined === tot1.b.declined - 1, JSON.stringify({a1, a2, b1: tot1.b, b2: tot2.b}));
await expectFail('editar una invitación con la versión vieja', () => as('nico', `select public.save_household($1,$2,'X','a',null,'[]'::jsonb,'{}')`, [rod.id, rodNow.updated_at]));
const rodV = (await as('nico', `select updated_at from households where id=$1`, [rod.id]))[0].updated_at;
const fresh = await as('nico', `select id, name, updated_at from guests where household_id=$1 order by position`, [rod.id]);
const luis = fresh.find(g => g.name === 'Luis'), ana = fresh.find(g => g.name === 'Ana');
await as('planner', `select public.save_household($1,$2,'Familia Rodríguez','a','Amigos facultad',$3::jsonb,$4)`, [rod.id, rodV, JSON.stringify([{id: ana.id, name: 'Ana Rodríguez', is_child: false, updated_at: ana.updated_at}, {name: 'Tomás', is_child: true}]), [luis.id]]);
const edited = await as('nico', `select name, is_child from guests where household_id=$1 order by position`, [rod.id]);
ok('editar: renombrar, agregar un niño y quitar a alguien', edited.map(g => `${g.name}${g.is_child ? '*' : ''}`).join() === 'Ana Rodríguez,Tomás*', edited.map(g => g.name).join());
await expectFail('un extraño no edita invitaciones ajenas', async () => as('extra', `select public.save_household($1,$2,'x','a',null,'[]'::jsonb,'{}')`, [rod.id, (await as('nico', `select updated_at from households where id=$1`, [rod.id]))[0].updated_at]));
ok('cupos por lado', (await as('nico', `update weddings set guest_quota_a=110, guest_quota_b=90 where id=$1 returning guest_quota_a`, [w]))[0].guest_quota_a === 110);
await expectFail('cupo negativo', () => as('nico', `update weddings set guest_quota_a=-1 where id=$1`, [w]));

// Calendario
const tok = (await as('nico', `select public.my_calendar_token($1) t`, [w]))[0].t;
ok('token de calendario largo y al azar', /^[0-9a-f]{64}$/.test(tok), tok);
ok('el token no cambia si no se regenera', (await as('nico', `select public.my_calendar_token($1) t`, [w]))[0].t === tok);
ok('cada miembro tiene el suyo', (await as('novia', `select public.my_calendar_token($1) t`, [w]))[0].t !== tok);
await expectFail('nadie lee la tabla de tokens (ni el de otro)', () => as('novia', `select token from calendar_tokens`));
await expectFail('un extraño no saca token de una boda ajena', () => as('extra', `select public.my_calendar_token($1)`, [w]));
await expectFail('un usuario no arma feeds', () => as('nico', `select public.calendar_feed($1)`, [tok]));
await expectFail('anon no arma feeds', () => as('anon', `select public.calendar_feed($1)`, [tok]));
await as('nico', `insert into tasks (wedding_id,title,due_date) values ($1,'Probar el menú, con la planner','2027-02-01'),($1,'Tarea hecha','2027-02-02')`, [w]);
await as('nico', `update tasks set done_at=now() where wedding_id=$1 and title='Tarea hecha'`, [w]);
await as('extra', `insert into tasks (wedding_id,title,due_date) values ($1,'Tarea de otra boda','2027-02-03')`, [w2]);
const feed = (await asService(`select public.calendar_feed($1) f`, [tok]))[0].f;
const uids = feed.match(/^UID:.*$/gm) ?? [];
ok('feed ICS con la fecha de la boda', feed.startsWith('BEGIN:VCALENDAR\r\n') && feed.includes(`UID:wedding-${w}@wedora`) && feed.includes('DTSTART;VALUE=DATE:20271113') && feed.includes('DTEND;VALUE=DATE:20271114'));
ok('feed: pago pendiente con fecha', feed.includes('SUMMARY:Pago: cuota DJ Rulo · US$ 300'));
ok('feed: tarea pendiente con fecha (texto escapado)', feed.includes('SUMMARY:Tarea: Probar el menú\\, con la planner'));
ok('feed: lo pagado y lo hecho no aparece', !feed.includes('Foto Pérez') && !feed.includes('Tarea hecha'));
ok('feed: nada de otra boda', !feed.includes('Tarea de otra boda'));
ok('feed: un UID estable por registro', new Set(uids).size === uids.length && uids.length === 3, uids.join(' '));
ok('token inválido → sin feed (la función devuelve 404)', (await asService(`select public.calendar_feed('nope') f`))[0].f === null);
const tokNuevo = (await as('nico', `select public.regenerate_calendar_token($1) t`, [w]))[0].t;
ok('al regenerar, el link anterior deja de funcionar', tokNuevo !== tok && (await asService(`select public.calendar_feed($1) f`, [tok]))[0].f === null && !!(await asService(`select public.calendar_feed($1) f`, [tokNuevo]))[0].f);

// Presupuestos: precio por persona
const vendorRow = async (id) => (await as('nico', `select quoted_amount, total_amount, priced_guests, updated_at from vendors where id=$1`, [id]))[0];
const [pp] = await as('nico', `insert into vendors (wedding_id,name,price_basis,unit_price,vat_mode,vat_rate) values ($1,'Catering por persona','per_person',50,'plus',10) returning id, updated_at`, [w]);
let ppRow = await vendorRow(pp.id);
ok('por persona: precio × invitados previstos, con IVA', Number(ppRow.quoted_amount) === 11000 && ppRow.priced_guests === 220 && Number(ppRow.total_amount) === 12100, JSON.stringify(ppRow));
const logBefore = (await as('nico', `select count(*)::int n from activity_log where row_id=$1`, [pp.id]))[0].n;
await as('novia', `update weddings set expected_guests=250 where id=$1`, [w]);
ppRow = await vendorRow(pp.id);
ok('cambian los previstos → el total cambia solo', Number(ppRow.quoted_amount) === 12500 && Number(ppRow.total_amount) === 13750 && ppRow.priced_guests === 250, JSON.stringify(ppRow));
ok('el recálculo no cambia la versión (nadie edita) ni va al historial', String(ppRow.updated_at) === String(pp.updated_at) && (await as('nico', `select count(*)::int n from activity_log where row_id=$1`, [pp.id]))[0].n === logBefore);
ok('con la versión que tenía abierta, el formulario guarda igual', (await as('planner', `update vendors set notes='Menú de 3 pasos' where id=$1 and updated_at=$2 returning id`, [pp.id, pp.updated_at])).length === 1);
await as('nico', `update vendors set guest_basis='confirmed' where id=$1`, [pp.id]);
const confirmed = async () => (await as('nico', `select count(*)::int n from guests where wedding_id=$1 and attending`, [w]))[0].n;
const c0 = await confirmed();
ok('por persona con los confirmados', (await vendorRow(pp.id)).priced_guests === c0 && Number((await vendorRow(pp.id)).quoted_amount) === c0 * 50, `${c0} confirmados`);
const [nuevo] = await as('nico', `select id from guests where wedding_id=$1 and attending is not true limit 1`, [w]);
await as('planner', `update guests set attending=true where id=$1`, [nuevo.id]);
ok('alguien más confirma → el total cambia solo', (await vendorRow(pp.id)).priced_guests === c0 + 1 && Number((await vendorRow(pp.id)).quoted_amount) === (c0 + 1) * 50);
await as('planner', `update guests set attending=false where id=$1`, [nuevo.id]);
ok('y si avisa que no viene, vuelve', (await vendorRow(pp.id)).priced_guests === c0);
const pedro = await get(h2.rsvp_token);
await submit(h2.rsvp_token, pedro.guests.map(g => ({ id: g.id, attending: true, menu: 'standard' })), pedro.version);
ok('confirmar desde el link público también recalcula', (await vendorRow(pp.id)).priced_guests === c0 + pedro.guests.length, `${pedro.guests.length} de la familia Gómez`);
const [ppTotal] = await as('nico', `update vendors set total_amount=9000 where id=$1 returning price_basis, quoted_amount, unit_price, priced_guests`, [pp.id]);
ok('una versión vieja de la app que manda solo el total lo pasa a precio total', ppTotal.price_basis === 'total' && Number(ppTotal.quoted_amount) === 9000 && ppTotal.unit_price === null && ppTotal.priced_guests === null, JSON.stringify(ppTotal));
await expectFail('estrellas fuera de 1..5', () => as('nico', `update vendors set rating=6 where id=$1`, [pp.id]));
await expectFail('seña requerida de más de 80 caracteres', () => as('nico', `update vendors set deposit_required=$2 where id=$1`, [pp.id, 'x'.repeat(81)]));
ok('validez, seña requerida y estrellas', (await as('nico', `update vendors set rating=4, quote_valid_until='2027-01-31', deposit_required='30% al reservar' where id=$1 returning rating`, [pp.id]))[0].rating === 4);

// Qué incluye cada presupuesto y el adjunto
await as('nico', `select public.set_vendor_items($1, $2::jsonb)`, [pp.id, JSON.stringify([{label:'Recepción',included:true},{label:'  ',included:true},{label:'Torta',included:false}])]);
ok('set_vendor_items guarda la lista en orden (sin vacíos)', (await as('planner', `select label, included, position from vendor_items where vendor_id=$1 order by position`, [pp.id])).map(r => `${r.position}:${r.label}:${r.included}`).join() === '0:Recepción:true,1:Torta:false');
await as('novia', `select public.set_vendor_items($1, $2::jsonb)`, [pp.id, JSON.stringify([{label:'Torta',included:true}])]);
ok('y la reemplaza entera', (await as('nico', `select label, included from vendor_items where vendor_id=$1`, [pp.id])).map(r => `${r.label}:${r.included}`).join() === 'Torta:true');
ok('un extraño no lee los ítems', (await as('extra', `select * from vendor_items`)).length === 0);
await expectFail('un extraño no agrega ítems a un proveedor ajeno', () => as('extra', `insert into vendor_items (wedding_id,vendor_id,label) values ($1,$2,'x')`, [w, pp.id]));
await expectFail('un extraño no reemplaza la lista de un proveedor ajeno', () => as('extra', `select public.set_vendor_items($1, '[{"label":"x"}]'::jsonb)`, [pp.id]));
ok('un extraño no edita ni borra ítems ajenos', (await as('extra', `update vendor_items set label='x' where vendor_id=$1 returning id`, [pp.id])).length === 0 && (await as('extra', `delete from vendor_items where vendor_id=$1 returning id`, [pp.id])).length === 0);
await expectFail('anon no lee ítems', () => as('anon', `select * from vendor_items`));
const [ajeno] = await as('extra', `insert into vendors (wedding_id,name) values ($1,'Ajeno') returning id`, [w2]);
await expectFail('un ítem no se cuelga de un proveedor de otra boda', () => as('nico', `insert into vendor_items (wedding_id,vendor_id,label) values ($1,$2,'x')`, [w, ajeno.id]));
const filePath = `${w}/presupuestos/${pp.id}/presupuesto.pdf`;
ok('adjunto del presupuesto', (await as('planner', `insert into vendor_files (wedding_id,vendor_id,path,name) values ($1,$2,$3,'presupuesto.pdf') returning uploaded_by`, [w, pp.id, filePath]))[0].uploaded_by === U.planner);
await expectFail('el adjunto va en la carpeta presupuestos de su boda', () => as('nico', `insert into vendor_files (wedding_id,vendor_id,path,name) values ($1,$2,$3,'x.pdf')`, [w, pp.id, `${w2}/presupuestos/x.pdf`]));
ok('un extraño no ve los adjuntos', (await as('extra', `select * from vendor_files`)).length === 0);
await expectFail('un extraño no agrega adjuntos a una boda ajena', () => as('extra', `insert into vendor_files (wedding_id,vendor_id,path,name) values ($1,$2,$3,'x.pdf')`, [w, pp.id, `${w}/presupuestos/x.pdf`]));
await as('nico', `delete from vendors where id=$1`, [pp.id]);
ok('al borrar el proveedor se borran sus ítems y adjuntos', (await db.query(`select (select count(*) from vendor_items where vendor_id=$1)::int + (select count(*) from vendor_files where vendor_id=$1)::int n`, [pp.id])).rows[0].n === 0);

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
