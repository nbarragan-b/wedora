-- ============================================================================
-- Confirmación de invitados sin datos erróneos
-- * rsvp_get devuelve una versión (households.updated_at) y rsvp_submit la exige:
--   si otro de la familia respondió en el medio, se rechaza en vez de pisarlo.
-- * Se valida en la base: todas las personas, cada una con viene/no viene, ids de esa familia,
--   menú válido y notas de hasta 300 caracteres.
-- * Fecha límite (weddings.rsvp_deadline): después, el link es solo de lectura.
-- * Origen de cada respuesta (guests.attending_source) e historial (rsvp_responses).
-- * Aviso "Cambió su respuesta" (households.rsvp_changed_at) hasta que el equipo lo marca visto.
-- * Máximo 20 envíos por link por hora.
-- ============================================================================

alter table public.weddings add column rsvp_deadline date;

alter table public.guests
  add column attending_source      text check (attending_source in ('guest', 'team')),
  add column attending_updated_at  timestamptz,
  add column attending_updated_by  uuid references auth.users (id) on delete set null;

-- Lo que ya estaba respondido, se considera cargado por el equipo.
update public.guests set attending_source = 'team', attending_updated_at = updated_at where attending is not null;

alter table public.households add column rsvp_changed_at timestamptz; -- null = no hay cambios sin ver

create table public.rsvp_responses (
  id            uuid primary key default gen_random_uuid(),
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  household_id  uuid not null,
  answers       jsonb not null, -- [{ id, name, attending, menu, dietary_notes }] tal como quedó
  created_at    timestamptz not null default now(),
  unique (id, wedding_id),
  foreign key (household_id, wedding_id) references public.households (id, wedding_id) on delete cascade
);
create index rsvp_responses_household_idx on public.rsvp_responses (household_id, created_at desc);

alter table public.rsvp_responses enable row level security;
create policy "miembros ven las respuestas" on public.rsvp_responses
  for select to authenticated using (public.is_member(wedding_id));
-- Solo se escribe desde rsvp_submit.
revoke all on public.rsvp_responses from anon, authenticated;
grant select on public.rsvp_responses to authenticated;

alter publication supabase_realtime add table public.rsvp_responses;

-- Cuando alguien del equipo cambia la asistencia desde la app, queda registrado quién y cuándo.
-- rsvp_submit completa estos datos por su cuenta (app.rsvp = on).
create or replace function public.track_attending()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.rsvp', true) = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.attending is not distinct from old.attending then
    new.attending_source := old.attending_source;
    new.attending_updated_at := old.attending_updated_at;
    new.attending_updated_by := old.attending_updated_by;
  elsif new.attending is null then
    new.attending_source := null;
    new.attending_updated_at := null;
    new.attending_updated_by := null;
  else
    new.attending_source := 'team';
    new.attending_updated_at := now();
    new.attending_updated_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger track_attending
  before insert or update on public.guests
  for each row execute function public.track_attending();

-- ¿Está cerrada la confirmación? La fecha límite cuenta en hora de Uruguay.
create or replace function public.rsvp_closed(p_deadline date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_deadline is not null and (now() at time zone 'America/Montevideo')::date > p_deadline;
$$;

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
    'version', h.updated_at,
    'deadline', w.rsvp_deadline,
    'closed', public.rsvp_closed(w.rsvp_deadline),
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

-- p_answers: [{ "id": uuid, "attending": bool, "menu": text, "dietary_notes": text }], una por persona.
-- p_version: la "version" que devolvió rsvp_get. Devuelve la versión nueva.
-- Los errores esperables traen un código en `hint` para que la página sepa qué mostrar.
drop function public.rsvp_submit(text, jsonb);
create function public.rsvp_submit(p_token text, p_answers jsonb, p_version timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household public.households;
  v_deadline date;
  v_changed boolean;
  v_version timestamptz;
begin
  select h.* into v_household
  from public.households h
  where h.rsvp_token = p_token
  for update;
  if not found then
    raise exception 'Link de confirmación inválido' using errcode = '22023', hint = 'rsvp_invalid';
  end if;

  select w.rsvp_deadline into v_deadline from public.weddings w where w.id = v_household.wedding_id;
  if public.rsvp_closed(v_deadline) then
    raise exception 'La confirmación cerró, escribile a los novios' using errcode = 'P0001', hint = 'rsvp_closed';
  end if;

  if (select count(*) from public.rsvp_responses r
      where r.household_id = v_household.id and r.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Demasiados envíos seguidos: probá de nuevo en un rato' using errcode = 'P0001', hint = 'rsvp_rate_limit';
  end if;

  if p_version is distinct from v_household.updated_at then
    raise exception 'Alguien de tu familia respondió recién: revisá y volvé a enviar'
      using errcode = 'P0001', hint = 'rsvp_version';
  end if;

  -- Validación: una respuesta por persona de la familia, completa y bien formada.
  if jsonb_typeof(p_answers) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_answers) a where jsonb_typeof(a) <> 'object') then
    raise exception 'Respuesta inválida' using errcode = '22023', hint = 'rsvp_bad_request';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where not exists (select 1 from public.guests g where g.household_id = v_household.id and g.id::text = a ->> 'id')
  ) then
    raise exception 'Hay personas que no son de esta invitación' using errcode = '22023', hint = 'rsvp_bad_request';
  end if;
  if (select count(distinct a ->> 'id') from jsonb_array_elements(p_answers) a) <> jsonb_array_length(p_answers)
     or exists (
       select 1 from public.guests g
       where g.household_id = v_household.id
         and not exists (select 1 from jsonb_array_elements(p_answers) a where a ->> 'id' = g.id::text)
     ) then
    raise exception 'Falta la respuesta de alguien de la familia' using errcode = '22023', hint = 'rsvp_incomplete';
  end if;
  if exists (select 1 from jsonb_array_elements(p_answers) a where jsonb_typeof(a -> 'attending') is distinct from 'boolean') then
    raise exception 'Cada persona tiene que decir si viene o no' using errcode = '22023', hint = 'rsvp_incomplete';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where coalesce(a ->> 'menu', 'standard') not in ('standard', 'vegetarian', 'vegan', 'celiac', 'kids', 'other')
  ) then
    raise exception 'Menú inválido' using errcode = '22023', hint = 'rsvp_bad_request';
  end if;
  if exists (select 1 from jsonb_array_elements(p_answers) a where length(trim(coalesce(a ->> 'dietary_notes', ''))) > 300) then
    raise exception 'Las notas pueden tener hasta 300 caracteres' using errcode = '22023', hint = 'rsvp_bad_request';
  end if;

  -- ¿Cambia algo que ya habían respondido? Queda el aviso para el equipo.
  select exists (
    select 1
    from public.guests g
    join jsonb_array_elements(p_answers) a on a ->> 'id' = g.id::text
    where g.household_id = v_household.id
      and g.attending is not null
      and (g.attending <> (a ->> 'attending')::boolean
           or ((a ->> 'attending')::boolean and g.menu <> coalesce(a ->> 'menu', 'standard')))
  ) into v_changed;

  perform set_config('app.rsvp', 'on', true);
  update public.guests g
  set attending = (a ->> 'attending')::boolean,
      menu = coalesce(a ->> 'menu', 'standard'),
      dietary_notes = nullif(trim(a ->> 'dietary_notes'), ''),
      attending_source = 'guest',
      attending_updated_at = now(),
      attending_updated_by = null
  from jsonb_array_elements(p_answers) a
  where g.household_id = v_household.id
    and g.id::text = a ->> 'id';
  perform set_config('app.rsvp', 'off', true);

  update public.households
  set responded_at = now(),
      rsvp_changed_at = case when v_changed then now() else rsvp_changed_at end
  where id = v_household.id
  returning updated_at into v_version;

  insert into public.rsvp_responses (wedding_id, household_id, answers)
  select v_household.wedding_id, v_household.id, jsonb_agg(jsonb_build_object(
    'id', g.id, 'name', g.name, 'attending', g.attending, 'menu', g.menu, 'dietary_notes', g.dietary_notes
  ) order by g.position, g.name)
  from public.guests g
  where g.household_id = v_household.id;

  return v_version;
end;
$$;

revoke execute on function public.rsvp_submit(text, jsonb, timestamptz) from public;
grant execute on function public.rsvp_get(text) to anon, authenticated;
grant execute on function public.rsvp_submit(text, jsonb, timestamptz) to anon, authenticated;
