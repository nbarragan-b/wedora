-- ============================================================================
-- Calendario: los vencimientos en el calendario del teléfono o de Google, sin abrir la app.
-- * calendar_tokens: un token por miembro y boda (64 caracteres al azar), privado y regenerable.
--   Va en una tabla aparte y no en members porque los miembros de una boda se ven entre sí
--   (y members manda cambios por tiempo real): así nadie ve el token de otro.
-- * calendar_feed(token): el feed ICS que sirve la Edge Function `calendar`.
-- ============================================================================

create table public.calendar_tokens (
  wedding_id  uuid not null,
  user_id     uuid not null,
  token       text not null unique
              default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at  timestamptz not null default now(),
  primary key (wedding_id, user_id),
  foreign key (wedding_id, user_id) references public.members (wedding_id, user_id) on delete cascade
);

-- Nadie lee la tabla directo: solo con las funciones de abajo, cada uno el suyo.
alter table public.calendar_tokens enable row level security;
revoke all on public.calendar_tokens from anon, authenticated;

-- El token del usuario actual para esa boda (lo crea la primera vez).
create or replace function public.my_calendar_token(p_wedding uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  if not public.is_member(p_wedding) then
    raise exception 'No sos parte de esta boda' using errcode = '42501';
  end if;
  insert into public.calendar_tokens (wedding_id, user_id)
  values (p_wedding, (select auth.uid()))
  on conflict (wedding_id, user_id) do nothing;
  select t.token into v_token
  from public.calendar_tokens t
  where t.wedding_id = p_wedding and t.user_id = (select auth.uid());
  return v_token;
end;
$$;

-- Token nuevo: el link anterior deja de funcionar.
create or replace function public.regenerate_calendar_token(p_wedding uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_member(p_wedding) then
    raise exception 'No sos parte de esta boda' using errcode = '42501';
  end if;
  insert into public.calendar_tokens (wedding_id, user_id, token)
  values (p_wedding, (select auth.uid()), v_token)
  on conflict (wedding_id, user_id) do update set token = excluded.token, created_at = now();
  return v_token;
end;
$$;

-- Texto para ICS: se escapan \ ; , y los saltos de línea.
create or replace function public.ics_text(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(replace(replace(coalesce(p_value, ''),
    '\', '\\'), ';', '\;'), ',', '\,'), E'\r', ''), E'\n', '\n');
$$;

-- "US$ 300" o "$ 12.000".
create or replace function public.ics_money(p_amount numeric, p_currency text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_currency when 'USD' then 'US$ ' else '$ ' end
         || replace(to_char(round(p_amount), 'FM999,999,999,990'), ',', '.');
$$;

-- El feed de una boda: la fecha de la boda, los pagos pendientes con fecha y las tareas pendientes
-- con fecha límite. Eventos de día completo, con UID estable por registro. null si el token no existe.
-- Las líneas largas las corta la Edge Function.
create or replace function public.calendar_feed(p_token text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_wedding public.weddings;
  v_names text;
  v_events text[] := '{}';
  r record;
  v_crlf constant text := E'\r\n';
begin
  select w.* into v_wedding
  from public.calendar_tokens t
  join public.weddings w on w.id = t.wedding_id
  where t.token = p_token;
  if not found then
    return null;
  end if;
  v_names := concat_ws(' y ', v_wedding.partner_a_name, v_wedding.partner_b_name);

  for r in
    -- La boda
    select 'wedding-' || v_wedding.id as uid, v_wedding.wedding_date as day,
           'Boda de ' || v_names as summary, v_wedding.venue as location, v_wedding.updated_at as stamp
    where v_wedding.wedding_date is not null
    union all
    -- Pagos pendientes con fecha (los de proveedores descartados no)
    select 'payment-' || p.id, p.due_date,
           'Pago: ' || case p.kind when 'deposit' then 'seña' when 'balance' then 'saldo' else 'cuota' end
             || ' ' || v.name || ' · ' || public.ics_money(p.amount, v.currency),
           null, p.updated_at
    from public.payments p
    join public.vendors v on v.id = p.vendor_id
    where p.wedding_id = v_wedding.id and p.paid_at is null and p.due_date is not null and v.stage <> 'discarded'
    union all
    -- Tareas pendientes con fecha límite
    select 'task-' || t.id, t.due_date, 'Tarea: ' || t.title, null, t.updated_at
    from public.tasks t
    where t.wedding_id = v_wedding.id and t.done_at is null and t.due_date is not null
    order by 2, 3
  loop
    v_events := v_events || array_to_string(array_remove(array[
      'BEGIN:VEVENT',
      'UID:' || r.uid || '@wedora',
      'DTSTAMP:' || to_char(r.stamp at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
      'DTSTART;VALUE=DATE:' || to_char(r.day, 'YYYYMMDD'),
      'DTEND;VALUE=DATE:' || to_char(r.day + 1, 'YYYYMMDD'),
      'SUMMARY:' || public.ics_text(r.summary),
      case when r.location is not null then 'LOCATION:' || public.ics_text(r.location) end,
      'TRANSP:TRANSPARENT',
      'END:VEVENT'
    ], null), v_crlf);
  end loop;

  return array_to_string(array[
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Wedora//Calendario de la boda//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:' || public.ics_text('Boda de ' || v_names),
    'X-WR-TIMEZONE:America/Montevideo',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H'
  ] || v_events || array['END:VCALENDAR'], v_crlf) || v_crlf;
end;
$$;

revoke execute on function public.my_calendar_token(uuid) from public, anon;
revoke execute on function public.regenerate_calendar_token(uuid) from public, anon;
revoke execute on function public.calendar_feed(text) from public, anon, authenticated;
grant execute on function public.my_calendar_token(uuid) to authenticated;
grant execute on function public.regenerate_calendar_token(uuid) to authenticated;
-- Solo la Edge Function (con la clave secreta) arma el feed.
grant execute on function public.calendar_feed(text) to service_role;
