-- ============================================================================
-- Invitados de cada uno
-- * "De parte de" (households.side) es obligatorio: ya no tiene valor por defecto.
--   No depende de quién carga: households.created_by es aparte ("Cargado por …").
-- * Cupos opcionales por lado (weddings.guest_quota_a / guest_quota_b).
-- * guest_side_totals: personas en la lista (sin contar a los que no vienen) y confirmadas por lado.
-- * add_households: crea una o varias invitaciones con sus personas, todo junto.
-- * save_household: edita una invitación y sus personas sin pisar lo que cambió otro.
-- ============================================================================

alter table public.households alter column side drop default;
alter table public.households
  add column created_by uuid default auth.uid() references auth.users (id) on delete set null;

alter table public.weddings
  add column guest_quota_a int check (guest_quota_a >= 0),
  add column guest_quota_b int check (guest_quota_b >= 0);

create view public.guest_side_totals
with (security_invoker = true)
as
select
  h.wedding_id,
  h.side,
  count(g.id) filter (where g.attending is distinct from false) as listed,
  count(g.id) filter (where g.attending)                        as confirmed,
  count(g.id) filter (where g.attending = false)                as declined
from public.households h
join public.guests g on g.household_id = h.id
group by h.wedding_id, h.side;
grant select on public.guest_side_totals to authenticated;

-- p_items: [{ "name": "Familia Pérez", "people": ["Jorge Pérez", "Marta Gómez"] }]
-- Sin personas, se carga una con el nombre de la invitación. Corre con los permisos de quien llama.
create or replace function public.add_households(p_wedding uuid, p_side text, p_group text, p_items jsonb)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_count int := 0;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'Lista inválida' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.households (wedding_id, name, side, group_name)
    values (p_wedding, trim(v_item ->> 'name'), p_side, nullif(trim(p_group), ''))
    returning id into v_id;

    insert into public.guests (wedding_id, household_id, name, position)
    select p_wedding, v_id, trim(p.name), (p.n - 1)::int
    from jsonb_array_elements_text(
      case when jsonb_array_length(coalesce(v_item -> 'people', '[]')) > 0 then v_item -> 'people'
           else jsonb_build_array(v_item ->> 'name') end
    ) with ordinality as p (name, n)
    where trim(p.name) <> '';
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Edita la invitación y sus personas en una sola vez.
-- p_version: households.updated_at como se leyó. p_people: [{ id?, name, is_child, updated_at? }] en orden;
-- sin id = persona nueva. p_removed: las que se quitan (nunca se borra a alguien que otro agregó en el medio).
-- Si algo cambió desde que se leyó, no guarda nada (hint = 'conflict').
create or replace function public.save_household(
  p_id uuid,
  p_version timestamptz,
  p_name text,
  p_side text,
  p_group text,
  p_people jsonb,
  p_removed uuid[]
)
returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  v_household public.households;
  v_person jsonb;
  v_position int := 0;
  v_version timestamptz;
begin
  select * into v_household from public.households where id = p_id for update;
  if not found or v_household.updated_at is distinct from p_version then
    raise exception 'Otra persona cambió esto mientras lo editabas' using errcode = 'P0001', hint = 'conflict';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_people) x
    where x ->> 'id' is not null
      and not exists (
        select 1 from public.guests g
        where g.id::text = x ->> 'id' and g.household_id = p_id
          and g.updated_at = (x ->> 'updated_at')::timestamptz
      )
  ) then
    raise exception 'Otra persona cambió esto mientras lo editabas' using errcode = 'P0001', hint = 'conflict';
  end if;

  update public.households
  set name = trim(p_name), side = p_side, group_name = nullif(trim(p_group), '')
  where id = p_id
  returning updated_at into v_version;

  delete from public.guests where household_id = p_id and id = any(coalesce(p_removed, '{}'));

  for v_person in select * from jsonb_array_elements(p_people) loop
    if v_person ->> 'id' is null then
      insert into public.guests (wedding_id, household_id, name, is_child, position)
      values (v_household.wedding_id, p_id, trim(v_person ->> 'name'),
              coalesce((v_person ->> 'is_child')::boolean, false), v_position);
    else
      update public.guests
      set name = trim(v_person ->> 'name'),
          is_child = coalesce((v_person ->> 'is_child')::boolean, false),
          position = v_position
      where id = (v_person ->> 'id')::uuid and household_id = p_id;
    end if;
    v_position := v_position + 1;
  end loop;

  return v_version;
end;
$$;

revoke execute on function public.add_households(uuid, text, text, jsonb) from public, anon;
revoke execute on function public.save_household(uuid, timestamptz, text, text, text, jsonb, uuid[]) from public, anon;
grant execute on function public.add_households(uuid, text, text, jsonb) to authenticated;
grant execute on function public.save_household(uuid, timestamptz, text, text, text, jsonb, uuid[]) to authenticated;
