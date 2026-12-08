-- ============================================================================
-- Planner de boda: esquema inicial
--
-- Reglas generales
-- * Todo cuelga de `weddings`. Cada tabla tiene `wedding_id` y el acceso se
--   controla con `members` + RLS: solo los miembros de una boda la ven y editan.
-- * Las referencias entre tablas usan claves compuestas (id, wedding_id) para
--   que nunca se pueda apuntar a un registro de otra boda.
-- * Altas sensibles (crear boda, invitar, sumarse, RSVP público) pasan por
--   funciones `security definer`, no por inserts directos.
-- * Los montos de un proveedor y sus pagos están en la moneda del proveedor.
--   La app convierte a la moneda de la boda con `weddings.usd_rate`.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bodas y miembros
-- ---------------------------------------------------------------------------
create table public.weddings (
  id               uuid primary key default gen_random_uuid(),
  partner_a_name   text not null check (length(partner_a_name) between 1 and 80),
  partner_b_name   text check (length(partner_b_name) <= 80),
  wedding_date     date,
  venue            text,
  expected_guests  int check (expected_guests >= 0),
  budget_total     numeric(12, 2) check (budget_total >= 0),
  currency         text not null default 'USD' check (currency in ('USD', 'UYU')),
  usd_rate         numeric(10, 4) check (usd_rate > 0), -- pesos por dólar
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.members (
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          text not null check (role in ('couple', 'planner')),
  display_name  text not null check (length(display_name) between 1 and 80),
  created_at    timestamptz not null default now(),
  primary key (wedding_id, user_id)
);
create index members_user_idx on public.members (user_id);

create table public.invitations (
  id            uuid primary key default gen_random_uuid(),
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  email         text not null check (email = lower(email) and email like '%@%'),
  role          text not null check (role in ('couple', 'planner')),
  display_name  text,
  invited_by    uuid not null default auth.uid() references auth.users (id),
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  unique (wedding_id, email)
);

-- ¿El usuario actual es miembro de la boda? Base de todas las políticas.
create or replace function public.is_member(p_wedding uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.wedding_id = p_wedding and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_role(p_wedding uuid, p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.wedding_id = p_wedding and m.user_id = (select auth.uid()) and m.role = p_role
  );
$$;

-- ---------------------------------------------------------------------------
-- Proveedores y pagos
-- ---------------------------------------------------------------------------
create table public.categories (
  id               uuid primary key default gen_random_uuid(),
  wedding_id       uuid not null references public.weddings (id) on delete cascade,
  name             text not null,
  required         boolean not null default false, -- cuenta para "qué falta"
  budget_estimate  numeric(12, 2) check (budget_estimate >= 0),
  position         int not null default 0,
  unique (wedding_id, name),
  unique (id, wedding_id)
);

create table public.vendors (
  id             uuid primary key default gen_random_uuid(),
  wedding_id     uuid not null references public.weddings (id) on delete cascade,
  category_id    uuid,
  name           text not null check (length(name) between 1 and 120),
  -- quoting: cotizando · hired: contratado/reservado · discarded: descartado.
  -- "Señado" y "Pagado" NO se guardan: salen de los pagos (ver vendor_balances).
  stage          text not null default 'quoting' check (stage in ('quoting', 'hired', 'discarded')),
  total_amount   numeric(12, 2) check (total_amount >= 0),
  currency       text not null default 'USD' check (currency in ('USD', 'UYU')),
  contact_name   text,
  phone          text,
  email          text,
  instagram      text,
  website        text check (website is null or website ~* '^https://'),
  notes          text,
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, wedding_id),
  foreign key (category_id, wedding_id) references public.categories (id, wedding_id)
    on delete set null (category_id)
);
create index vendors_wedding_idx on public.vendors (wedding_id);

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  vendor_id     uuid not null,
  kind          text not null default 'installment' check (kind in ('deposit', 'installment', 'balance')),
  amount        numeric(12, 2) not null check (amount > 0), -- en la moneda del proveedor
  due_date      date,
  paid_at       date, -- null = pendiente
  method        text,
  receipt_path  text, -- archivo en el bucket wedding-files
  notes         text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (vendor_id, wedding_id) references public.vendors (id, wedding_id) on delete cascade
);
create index payments_vendor_idx on public.payments (vendor_id);
create index payments_due_idx on public.payments (wedding_id, due_date) where paid_at is null;

-- Saldo y estado de cada proveedor, calculados a partir de los pagos.
create view public.vendor_balances
with (security_invoker = true)
as
select
  v.id                                                        as vendor_id,
  v.wedding_id,
  v.currency,
  v.total_amount                                              as total,
  coalesce(sum(p.amount) filter (where p.paid_at is not null), 0) as paid,
  case when v.total_amount is null then null
       else greatest(v.total_amount - coalesce(sum(p.amount) filter (where p.paid_at is not null), 0), 0)
  end                                                         as remaining,
  coalesce(sum(p.amount) filter (where p.paid_at is null), 0) as scheduled_unpaid,
  min(p.due_date) filter (where p.paid_at is null)            as next_due_date,
  case
    when v.stage = 'discarded' then 'discarded'
    when v.stage = 'quoting' then 'quoting'
    when coalesce(sum(p.amount) filter (where p.paid_at is not null), 0) = 0 then 'hired'
    when v.total_amount is not null
         and coalesce(sum(p.amount) filter (where p.paid_at is not null), 0) >= v.total_amount then 'paid'
    else 'deposit_paid'
  end                                                         as status
from public.vendors v
left join public.payments p on p.vendor_id = v.id
group by v.id;

-- Qué rubros obligatorios todavía no tienen a nadie contratado.
create view public.category_status
with (security_invoker = true)
as
select
  c.id                                              as category_id,
  c.wedding_id,
  c.name,
  c.required,
  c.budget_estimate,
  c.position,
  count(v.id) filter (where v.stage = 'hired')      as hired_count,
  count(v.id) filter (where v.stage = 'quoting')    as quoting_count,
  (c.required and count(v.id) filter (where v.stage = 'hired') = 0) as missing
from public.categories c
left join public.vendors v on v.category_id = c.id
group by c.id;

-- ---------------------------------------------------------------------------
-- Invitados, mesas y plano
-- ---------------------------------------------------------------------------
create table public.households (
  id            uuid primary key default gen_random_uuid(),
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  name          text not null check (length(name) between 1 and 120), -- "Familia Pérez"
  side          text not null default 'both' check (side in ('a', 'b', 'both')),
  group_name    text, -- Familia, Amigos, Trabajo…
  rsvp_token    text not null unique default replace(gen_random_uuid()::text, '-', ''),
  responded_at  timestamptz,
  phone         text,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, wedding_id)
);
create index households_wedding_idx on public.households (wedding_id);

create table public.floor_plans (
  id            uuid primary key default gen_random_uuid(),
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  name          text not null default 'Plano del salón',
  image_path    text, -- imagen del plano en el bucket wedding-files
  image_width   int check (image_width > 0),
  image_height  int check (image_height > 0),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, wedding_id)
);
create unique index floor_plans_one_active on public.floor_plans (wedding_id) where is_active;

create table public.seating_tables (
  id             uuid primary key default gen_random_uuid(),
  wedding_id     uuid not null references public.weddings (id) on delete cascade,
  floor_plan_id  uuid,
  label          text not null check (length(label) between 1 and 40),
  shape          text not null default 'round' check (shape in ('round', 'rect', 'square')),
  capacity       int not null default 10 check (capacity between 1 and 40),
  is_head        boolean not null default false, -- mesa principal
  -- Posición relativa sobre la imagen del plano (0 a 1): no depende del tamaño del salón.
  x              real check (x between 0 and 1),
  y              real check (y between 0 and 1),
  rotation       real not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, wedding_id),
  foreign key (floor_plan_id, wedding_id) references public.floor_plans (id, wedding_id)
    on delete set null (floor_plan_id)
);
create index seating_tables_wedding_idx on public.seating_tables (wedding_id);

create table public.guests (
  id             uuid primary key default gen_random_uuid(),
  wedding_id     uuid not null references public.weddings (id) on delete cascade,
  household_id   uuid not null,
  name           text not null check (length(name) between 1 and 120),
  is_child       boolean not null default false,
  attending      boolean, -- null = sin responder
  menu           text not null default 'standard'
                 check (menu in ('standard', 'vegetarian', 'vegan', 'celiac', 'kids', 'other')),
  dietary_notes  text check (length(dietary_notes) <= 300),
  table_id       uuid,
  position       int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, wedding_id),
  foreign key (household_id, wedding_id) references public.households (id, wedding_id) on delete cascade,
  foreign key (table_id, wedding_id) references public.seating_tables (id, wedding_id)
    on delete set null (table_id)
);
create index guests_wedding_idx on public.guests (wedding_id);
create index guests_household_idx on public.guests (household_id);
create index guests_table_idx on public.guests (table_id);

-- Reglas para sentar: quiénes van juntos y quiénes separados.
create table public.seating_rules (
  id          uuid primary key default gen_random_uuid(),
  wedding_id  uuid not null references public.weddings (id) on delete cascade,
  guest_a     uuid not null,
  guest_b     uuid not null,
  kind        text not null check (kind in ('together', 'apart')),
  created_at  timestamptz not null default now(),
  check (guest_a <> guest_b),
  foreign key (guest_a, wedding_id) references public.guests (id, wedding_id) on delete cascade,
  foreign key (guest_b, wedding_id) references public.guests (id, wedding_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Checklist, cronograma y música
-- ---------------------------------------------------------------------------
create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  wedding_id  uuid not null references public.weddings (id) on delete cascade,
  title       text not null check (length(title) between 1 and 200),
  -- Etapa: 12m = 12 meses o más, 9m = 9 a 6, 6m = 6 a 3, 3m = 3 a 1, 1m = último mes, 1w = última semana
  stage       text not null default '12m' check (stage in ('12m', '9m', '6m', '3m', '1m', '1w')),
  due_date    date,
  assignee    text not null default 'couple' check (assignee in ('couple', 'a', 'b', 'planner', 'all')),
  done_at     timestamptz,
  notes       text,
  position    int not null default 0,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index tasks_wedding_idx on public.tasks (wedding_id);

create table public.timeline_items (
  id              uuid primary key default gen_random_uuid(),
  wedding_id      uuid not null references public.weddings (id) on delete cascade,
  starts_at       time not null,
  after_midnight  boolean not null default false, -- 02:00 va después de 23:30
  title           text not null,
  details         text,
  owner           text, -- Planner, DJ, Catering…
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.songs (
  id          uuid primary key default gen_random_uuid(),
  wedding_id  uuid not null references public.weddings (id) on delete cascade,
  moment      text not null default 'party'
              check (moment in ('ceremony', 'entrance', 'waltz', 'first_dance', 'party', 'cake', 'closing', 'do_not_play')),
  title       text,
  artist      text,
  url         text check (url is null or url ~* '^https://'),
  notes       text,
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Historial de cambios (quién cambió qué)
-- ---------------------------------------------------------------------------
create table public.activity_log (
  id          bigint generated always as identity primary key,
  wedding_id  uuid not null references public.weddings (id) on delete cascade,
  actor       uuid default auth.uid(),
  table_name  text not null,
  row_id      uuid,
  action      text not null check (action in ('insert', 'update', 'delete')),
  changes     jsonb,
  at          timestamptz not null default now()
);
create index activity_log_wedding_idx on public.activity_log (wedding_id, at desc);

create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wedding uuid := coalesce(new.wedding_id, old.wedding_id);
  v_changes jsonb;
begin
  -- Los datos iniciales de una boda nueva no ensucian el historial.
  if current_setting('app.skip_activity_log', true) = 'on' then
    return null;
  end if;
  -- Al borrar una boda en cascada, la boda ya no existe: no se registra nada.
  if not exists (select 1 from public.weddings w where w.id = v_wedding) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, n.value) into v_changes
    from jsonb_each(to_jsonb(new)) n
    where n.key not in ('updated_at')
      and to_jsonb(old) -> n.key is distinct from n.value;
    if v_changes is null then
      return null;
    end if;
  elsif tg_op = 'DELETE' then
    v_changes := to_jsonb(old);
  end if;

  insert into public.activity_log (wedding_id, table_name, row_id, action, changes)
  values (v_wedding, tg_table_name, coalesce(new.id, old.id), lower(tg_op), v_changes);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'weddings', 'vendors', 'payments', 'households', 'floor_plans', 'seating_tables',
    'guests', 'tasks', 'timeline_items', 'songs'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;

  foreach t in array array[
    'vendors', 'payments', 'households', 'guests', 'seating_tables', 'tasks'
  ] loop
    execute format(
      'create trigger log_activity after insert or update or delete on public.%I
         for each row execute function public.log_activity()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.weddings enable row level security;
alter table public.members enable row level security;
alter table public.invitations enable row level security;
alter table public.activity_log enable row level security;

create policy "miembros ven su boda" on public.weddings
  for select to authenticated using (public.is_member(id));
create policy "miembros editan su boda" on public.weddings
  for update to authenticated using (public.is_member(id)) with check (public.is_member(id));
create policy "quien la creó la puede borrar" on public.weddings
  for delete to authenticated using (created_by = (select auth.uid()));

create policy "miembros ven a los miembros" on public.members
  for select to authenticated using (public.is_member(wedding_id));
create policy "cada uno edita su nombre" on public.members
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "salir o que la pareja saque a alguien" on public.members
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.has_role(wedding_id, 'couple'));

create policy "miembros ven invitaciones" on public.invitations
  for select to authenticated using (public.is_member(wedding_id));
create policy "la pareja cancela invitaciones" on public.invitations
  for delete to authenticated using (public.has_role(wedding_id, 'couple'));

create policy "miembros ven el historial" on public.activity_log
  for select to authenticated using (public.is_member(wedding_id));

-- Tablas de trabajo: cualquier miembro lee y escribe.
do $$
declare
  t text;
begin
  foreach t in array array[
    'categories', 'vendors', 'payments', 'households', 'floor_plans', 'seating_tables',
    'guests', 'seating_rules', 'tasks', 'timeline_items', 'songs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "miembros leen" on public.%I for select to authenticated
         using (public.is_member(wedding_id))', t);
    execute format(
      'create policy "miembros agregan" on public.%I for insert to authenticated
         with check (public.is_member(wedding_id))', t);
    execute format(
      'create policy "miembros editan" on public.%I for update to authenticated
         using (public.is_member(wedding_id)) with check (public.is_member(wedding_id))', t);
    execute format(
      'create policy "miembros borran" on public.%I for delete to authenticated
         using (public.is_member(wedding_id))', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Datos iniciales de cada boda
-- ---------------------------------------------------------------------------
create or replace function public.seed_wedding_defaults(p_wedding uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.skip_activity_log', 'on', true);

  insert into public.categories (wedding_id, name, required, position)
  select p_wedding, c.name, c.required, c.position
  from (values
    ('Salón', true, 1), ('Catering', true, 2), ('Bebida', false, 3),
    ('Foto y video', true, 4), ('Música y DJ', true, 5), ('Ambientación y flores', false, 6),
    ('Vestuario', false, 7), ('Belleza', false, 8), ('Invitaciones', false, 9),
    ('Torta y mesa dulce', false, 10), ('Alianzas', false, 11), ('Ceremonia y Registro Civil', false, 12),
    ('Transporte', false, 13), ('Otros', false, 14)
  ) as c (name, required, position);

  insert into public.tasks (wedding_id, title, stage, assignee, position)
  select p_wedding, t.title, t.stage, t.assignee, t.position
  from (values
    ('Fijar la fecha', '12m', 'couple', 1),
    ('Definir el presupuesto total', '12m', 'couple', 2),
    ('Armar la lista preliminar de invitados', '12m', 'couple', 3),
    ('Reservar el salón', '12m', 'couple', 4),
    ('Preguntar al salón qué incluye y si permite bebida propia', '12m', 'planner', 5),
    ('Elegir y contratar el catering', '12m', 'planner', 6),
    ('Reservar fecha en el Registro Civil y ver requisitos', '9m', 'couple', 1),
    ('Contratar foto y video', '9m', 'couple', 2),
    ('Contratar DJ, sonido e iluminación', '9m', 'planner', 3),
    ('Definir ambientación y flores', '9m', 'planner', 4),
    ('Mandar el save the date', '9m', 'couple', 5),
    ('Elegir el vestuario', '6m', 'couple', 1),
    ('Elegir torta y mesa dulce', '6m', 'couple', 2),
    ('Encargar las alianzas', '6m', 'couple', 3),
    ('Contratar peinado y maquillaje', '6m', 'couple', 4),
    ('Armar lista de regalos o cuenta para regalos', '6m', 'couple', 5),
    ('Mandar invitaciones y links de confirmación', '3m', 'couple', 1),
    ('Elegir las canciones de los momentos clave', '3m', 'couple', 2),
    ('Degustación final y menú definitivo', '3m', 'all', 3),
    ('Cargar el plano del salón', '3m', 'planner', 4),
    ('Cerrar confirmados y menús especiales', '1m', 'couple', 1),
    ('Armar la distribución de mesas', '1m', 'all', 2),
    ('Pasar el cronograma del día a los proveedores', '1m', 'planner', 3),
    ('Pagar saldos a proveedores', '1w', 'couple', 1),
    ('Reunión final con la planner y los proveedores', '1w', 'all', 2),
    ('Preparar sobres de pago y kit de emergencia', '1w', 'planner', 3)
  ) as t (title, stage, assignee, position);

  perform set_config('app.skip_activity_log', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Funciones que llama la app
-- ---------------------------------------------------------------------------

-- Crea una boda, suma al usuario como parte de la pareja y carga los datos iniciales.
create or replace function public.create_wedding(
  p_partner_a_name text,
  p_partner_b_name text default null,
  p_wedding_date date default null,
  p_venue text default null,
  p_expected_guests int default null,
  p_display_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_wedding uuid;
begin
  if v_user is null then
    raise exception 'Tenés que iniciar sesión' using errcode = '28000';
  end if;

  insert into public.weddings (partner_a_name, partner_b_name, wedding_date, venue, expected_guests, created_by)
  values (trim(p_partner_a_name), nullif(trim(p_partner_b_name), ''), p_wedding_date, p_venue, p_expected_guests, v_user)
  returning id into v_wedding;

  insert into public.members (wedding_id, user_id, role, display_name)
  values (v_wedding, v_user, 'couple', coalesce(nullif(trim(p_display_name), ''), trim(p_partner_a_name)));

  perform public.seed_wedding_defaults(v_wedding);
  return v_wedding;
end;
$$;

-- La pareja invita por mail. La persona entra con ese mail y llama a claim_invitations().
create or replace function public.invite_member(
  p_wedding uuid,
  p_email text,
  p_role text,
  p_display_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.has_role(p_wedding, 'couple') then
    raise exception 'Solo la pareja puede invitar' using errcode = '42501';
  end if;

  insert into public.invitations (wedding_id, email, role, display_name, invited_by)
  values (p_wedding, lower(trim(p_email)), p_role, nullif(trim(p_display_name), ''), (select auth.uid()))
  on conflict (wedding_id, email) do update
    set role = excluded.role, display_name = excluded.display_name, accepted_at = null
  returning id into v_id;
  return v_id;
end;
$$;

-- Suma al usuario a las bodas a las que lo invitaron (por su mail). Devuelve cuántas.
create or replace function public.claim_invitations()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_count int := 0;
  r record;
begin
  if v_user is null or v_email is null then
    return 0;
  end if;

  for r in
    select * from public.invitations i
    where i.email = v_email and i.accepted_at is null
  loop
    insert into public.members (wedding_id, user_id, role, display_name)
    values (r.wedding_id, v_user, r.role, coalesce(r.display_name, split_part(v_email, '@', 1)))
    on conflict (wedding_id, user_id) do nothing;
    update public.invitations set accepted_at = now() where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- RSVP público: lo usan los invitados desde el link, sin cuenta.
create or replace function public.rsvp_get(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'household', h.name,
    'responded_at', h.responded_at,
    'wedding', jsonb_build_object(
      'partner_a_name', w.partner_a_name,
      'partner_b_name', w.partner_b_name,
      'wedding_date', w.wedding_date,
      'venue', w.venue
    ),
    'guests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'is_child', g.is_child,
        'attending', g.attending, 'menu', g.menu, 'dietary_notes', g.dietary_notes
      ) order by g.position, g.name)
      from public.guests g where g.household_id = h.id
    ), '[]'::jsonb)
  )
  from public.households h
  join public.weddings w on w.id = h.wedding_id
  where h.rsvp_token = p_token;
$$;

-- p_answers: [{ "id": uuid, "attending": bool, "menu": text, "dietary_notes": text }]
create or replace function public.rsvp_submit(p_token text, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  select h.id into v_household from public.households h where h.rsvp_token = p_token;
  if v_household is null then
    raise exception 'Link de confirmación inválido' using errcode = '22023';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 30 then
    raise exception 'Respuesta inválida' using errcode = '22023';
  end if;

  update public.guests g
  set attending = (a ->> 'attending')::boolean,
      menu = coalesce(nullif(a ->> 'menu', ''), g.menu),
      dietary_notes = left(nullif(trim(a ->> 'dietary_notes'), ''), 300)
  from jsonb_array_elements(p_answers) a
  where g.household_id = v_household
    and g.id = (a ->> 'id')::uuid;

  update public.households set responded_at = now() where id = v_household;
end;
$$;

-- Permisos de ejecución (Supabase da EXECUTE a anon y authenticated por defecto).
revoke execute on function public.seed_wedding_defaults(uuid) from public, anon, authenticated;
revoke execute on function public.create_wedding(text, text, date, text, int, text) from public, anon;
revoke execute on function public.invite_member(uuid, text, text, text) from public, anon;
revoke execute on function public.claim_invitations() from public, anon;
grant execute on function public.create_wedding(text, text, date, text, int, text) to authenticated;
grant execute on function public.invite_member(uuid, text, text, text) to authenticated;
grant execute on function public.claim_invitations() to authenticated;
grant execute on function public.rsvp_get(text) to anon, authenticated;
grant execute on function public.rsvp_submit(text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Archivos: contratos, comprobantes y el plano del salón.
-- Ruta: <wedding_id>/<carpeta>/<archivo>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('wedding-files', 'wedding-files', false)
on conflict (id) do nothing;

create or replace function public.file_wedding_id(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return ((storage.foldername(p_name))[1])::uuid;
exception when others then
  return null;
end;
$$;

create policy "miembros leen archivos" on storage.objects
  for select to authenticated
  using (bucket_id = 'wedding-files' and public.is_member(public.file_wedding_id(name)));
create policy "miembros suben archivos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'wedding-files' and public.is_member(public.file_wedding_id(name)));
create policy "miembros reemplazan archivos" on storage.objects
  for update to authenticated
  using (bucket_id = 'wedding-files' and public.is_member(public.file_wedding_id(name)));
create policy "miembros borran archivos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'wedding-files' and public.is_member(public.file_wedding_id(name)));

-- ---------------------------------------------------------------------------
-- Tiempo real: la app escucha cambios de estas tablas.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.weddings, public.members, public.categories, public.vendors, public.payments,
  public.households, public.guests, public.floor_plans, public.seating_tables,
  public.tasks, public.timeline_items, public.songs;
