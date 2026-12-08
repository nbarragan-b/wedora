-- ============================================================================
-- Presupuestos: comparar opciones de un mismo rubro
-- * vendors.price_basis: 'total' o 'per_person' (típico del catering). Por persona, quoted_amount es
--   unit_price × invitados: los previstos (weddings.expected_guests) o los confirmados (guests.attending),
--   según guest_basis. priced_guests guarda cuántos se usaron ("a 220 personas"). Cuando cambia esa
--   cantidad, el total se recalcula solo, sin cambiar la versión (updated_at) ni ensuciar el historial.
-- * vendors.rating (1 a 5, "cuánto nos gustó"), quote_valid_until y deposit_required ("30% al reservar").
-- * vendor_items: qué incluye y qué no cada presupuesto ("4 horas de cobertura", "Drone").
-- * vendor_files: el PDF o la foto del presupuesto, en el bucket wedding-files bajo <wedding_id>/presupuestos/.
-- ============================================================================

alter table public.vendors
  add column price_basis       text not null default 'total' check (price_basis in ('total', 'per_person')),
  add column unit_price        numeric(12, 2) check (unit_price >= 0),
  add column guest_basis       text not null default 'expected' check (guest_basis in ('expected', 'confirmed')),
  add column priced_guests     int,
  add column rating            smallint check (rating between 1 and 5),
  add column quote_valid_until date,
  add column deposit_required  text check (length(deposit_required) <= 80);

-- updated_at cambia en cada update, salvo en un recálculo automático (app.keep_updated_at): ese no es un
-- cambio de nadie y no tiene que hacer saltar el aviso de edición simultánea a quien está editando.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.keep_updated_at', true) = 'on' then
    return new;
  end if;
  new.updated_at := greatest(now(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

-- El total con IVA, ahora también por persona.
create or replace function public.compute_vendor_total()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Una versión vieja de la app manda solo total_amount: se toma como precio total con IVA incluido.
  if tg_op = 'INSERT' then
    if new.quoted_amount is null and new.total_amount is not null and new.price_basis = 'total' then
      new.quoted_amount := new.total_amount;
      new.vat_mode := 'included';
    end if;
  elsif new.total_amount is distinct from old.total_amount
        and new.quoted_amount is not distinct from old.quoted_amount
        and new.vat_mode is not distinct from old.vat_mode
        and new.vat_rate is not distinct from old.vat_rate
        and new.price_basis is not distinct from old.price_basis
        and new.unit_price is not distinct from old.unit_price then
    new.quoted_amount := new.total_amount;
    new.vat_mode := 'included';
    new.price_basis := 'total';
  end if;

  if new.price_basis = 'per_person' then
    new.priced_guests := case new.guest_basis
      when 'confirmed' then (select count(*)::int from public.guests g where g.wedding_id = new.wedding_id and g.attending)
      else (select w.expected_guests from public.weddings w where w.id = new.wedding_id)
    end;
    new.quoted_amount := case
      when new.unit_price is null or new.priced_guests is null then null
      else round(new.unit_price * new.priced_guests, 2)
    end;
  else
    new.unit_price := null;
    new.priced_guests := null;
  end if;

  new.total_amount := case
    when new.vat_mode = 'plus' then round(new.quoted_amount * (1 + new.vat_rate / 100), 2)
    else new.quoted_amount
  end;
  return new;
end;
$$;

-- Recalcula los proveedores por persona de una boda que cuentan previstos o confirmados.
create or replace function public.reprice_per_person(p_wedding uuid, p_basis text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log text := coalesce(current_setting('app.skip_activity_log', true), 'off');
begin
  -- Al borrar la boda en cascada ya no existe: no hay nada que recalcular.
  if not exists (select 1 from public.weddings w where w.id = p_wedding)
     or not exists (
       select 1 from public.vendors v
       where v.wedding_id = p_wedding and v.price_basis = 'per_person' and v.guest_basis = p_basis
     ) then
    return;
  end if;
  perform set_config('app.skip_activity_log', 'on', true);
  perform set_config('app.keep_updated_at', 'on', true);
  -- Un update sin cambios: compute_vendor_total vuelve a contar y calcula el total.
  update public.vendors set unit_price = unit_price
  where wedding_id = p_wedding and price_basis = 'per_person' and guest_basis = p_basis;
  perform set_config('app.keep_updated_at', 'off', true);
  perform set_config('app.skip_activity_log', v_log, true);
end;
$$;
revoke execute on function public.reprice_per_person(uuid, text) from public, anon, authenticated;

create or replace function public.reprice_expected()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.reprice_per_person(new.id, 'expected');
  return null;
end;
$$;

create or replace function public.reprice_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wedding uuid;
begin
  if tg_op = 'DELETE' then
    v_wedding := old.wedding_id;
  else
    v_wedding := new.wedding_id;
  end if;
  perform public.reprice_per_person(v_wedding, 'confirmed');
  return null;
end;
$$;
revoke execute on function public.reprice_expected() from public, anon, authenticated;
revoke execute on function public.reprice_confirmed() from public, anon, authenticated;

create trigger reprice_expected
  after update of expected_guests on public.weddings
  for each row when (old.expected_guests is distinct from new.expected_guests)
  execute function public.reprice_expected();
create trigger reprice_confirmed_update
  after update of attending on public.guests
  for each row when (old.attending is distinct from new.attending)
  execute function public.reprice_confirmed();
create trigger reprice_confirmed_insert
  after insert on public.guests
  for each row when (new.attending)
  execute function public.reprice_confirmed();
create trigger reprice_confirmed_delete
  after delete on public.guests
  for each row when (old.attending)
  execute function public.reprice_confirmed();

-- ---------------------------------------------------------------------------
-- Qué incluye cada presupuesto
-- ---------------------------------------------------------------------------
create table public.vendor_items (
  id          uuid primary key default gen_random_uuid(),
  wedding_id  uuid not null references public.weddings (id) on delete cascade,
  vendor_id   uuid not null,
  label       text not null check (length(trim(label)) between 1 and 120),
  included    boolean not null default true,
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  unique (id, wedding_id),
  foreign key (vendor_id, wedding_id) references public.vendors (id, wedding_id) on delete cascade
);
create index vendor_items_vendor_idx on public.vendor_items (vendor_id);

-- Reemplaza la lista entera de un proveedor (así la guarda el formulario).
-- p_items: [{ "label": "Drone", "included": false }] en orden. Corre con los permisos de quien llama.
create or replace function public.set_vendor_items(p_vendor uuid, p_items jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_wedding uuid;
begin
  select v.wedding_id into v_wedding from public.vendors v where v.id = p_vendor;
  if v_wedding is null then
    raise exception 'Proveedor no encontrado' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 60 then
    raise exception 'Lista inválida' using errcode = '22023';
  end if;
  delete from public.vendor_items where vendor_id = p_vendor;
  insert into public.vendor_items (wedding_id, vendor_id, label, included, position)
  select v_wedding, p_vendor, x.label, x.included, (row_number() over (order by x.n) - 1)::int
  from (
    select trim(e.item ->> 'label') as label, coalesce((e.item ->> 'included')::boolean, true) as included, e.n
    from jsonb_array_elements(p_items) with ordinality as e (item, n)
  ) x
  where x.label <> '';
end;
$$;
revoke execute on function public.set_vendor_items(uuid, jsonb) from public, anon;
grant execute on function public.set_vendor_items(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- El presupuesto en PDF o foto
-- ---------------------------------------------------------------------------
create table public.vendor_files (
  id           uuid primary key default gen_random_uuid(),
  wedding_id   uuid not null references public.weddings (id) on delete cascade,
  vendor_id    uuid not null,
  -- <wedding_id>/presupuestos/<vendor_id>/<archivo>: las políticas del bucket miran la primera carpeta.
  path         text not null unique
               check (split_part(path, '/', 1) = wedding_id::text and split_part(path, '/', 2) = 'presupuestos'),
  name         text not null check (length(name) between 1 and 200),
  uploaded_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (id, wedding_id),
  foreign key (vendor_id, wedding_id) references public.vendors (id, wedding_id) on delete cascade
);
create index vendor_files_vendor_idx on public.vendor_files (vendor_id);

do $$
declare
  t text;
begin
  foreach t in array array['vendor_items', 'vendor_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "miembros leen" on public.%I for select to authenticated using (public.is_member(wedding_id))', t);
    execute format(
      'create policy "miembros agregan" on public.%I for insert to authenticated with check (public.is_member(wedding_id))', t);
    execute format(
      'create policy "miembros borran" on public.%I for delete to authenticated using (public.is_member(wedding_id))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end;
$$;
create policy "miembros editan" on public.vendor_items
  for update to authenticated using (public.is_member(wedding_id)) with check (public.is_member(wedding_id));
grant select, insert, update, delete on public.vendor_items to authenticated;
grant select, insert, delete on public.vendor_files to authenticated;

create trigger log_activity after insert or update or delete on public.vendor_files
  for each row execute function public.log_activity();

alter publication supabase_realtime add table public.vendor_items, public.vendor_files;
