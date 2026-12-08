-- ============================================================================
-- Tipo de cambio automático (solo USD y UYU)
-- * exchange_rates: cotización del dólar que guarda la Edge Function fetch-exchange-rate
--   (BROU; si falla, BCU). Datos de datosUruguay.com, licencia CC BY 4.0.
--   Es la misma para todas las bodas: es la única tabla sin wedding_id. Solo lectura para miembros.
-- * weddings.fx_mode: 'auto' (cotización BROU) o 'manual' (usd_rate, como antes).
-- * payments.fx_rate: el tipo de cambio del día en que se pagó. Lo pagado se convierte con su
--   fx_rate; lo pendiente, con la cotización de hoy.
-- ============================================================================

create table public.exchange_rates (
  date        date not null,
  source      text not null check (source in ('BROU', 'BCU')),
  -- Pesos por dólar. Fuera de 20..80 es un dato roto: no se guarda.
  buy         numeric(10, 4) not null check (buy between 20 and 80),
  sell        numeric(10, 4) not null check (sell between 20 and 80),
  ebrou_buy   numeric(10, 4) check (ebrou_buy between 20 and 80),
  ebrou_sell  numeric(10, 4) check (ebrou_sell between 20 and 80),
  fetched_at  timestamptz not null default now(),
  primary key (date, source)
);

alter table public.exchange_rates enable row level security;
create policy "miembros leen la cotización" on public.exchange_rates
  for select to authenticated
  using (exists (select 1 from public.members m where m.user_id = (select auth.uid())));
revoke all on public.exchange_rates from anon, authenticated;
grant select on public.exchange_rates to authenticated;
grant select, insert, update on public.exchange_rates to service_role;

alter table public.weddings
  add column fx_mode  text not null default 'auto' check (fx_mode in ('auto', 'manual')),
  -- Compra: lo que paga el banco por tus dólares. Venta: lo que cobra por venderte dólares.
  add column fx_side  text not null default 'sell' check (fx_side in ('buy', 'sell')),
  add column fx_ebrou boolean not null default false;
-- Las bodas que ya tenían un tipo de cambio cargado a mano lo siguen usando.
update public.weddings set fx_mode = 'manual' where usd_rate is not null;

alter table public.payments
  add column fx_rate numeric(10, 4) check (fx_rate > 0);

-- Pesos por dólar para una boda: el manual, o la última cotización hasta p_on (hoy si es null).
-- En automático, si todavía no hay cotización, usa el manual si hay uno.
create or replace function public.wedding_usd_rate(p_wedding uuid, p_on date default null)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case
    when w.fx_mode = 'manual' then w.usd_rate
    else coalesce((
      select case
        when w.fx_side = 'buy' then coalesce(case when w.fx_ebrou then r.ebrou_buy end, r.buy)
        else coalesce(case when w.fx_ebrou then r.ebrou_sell end, r.sell)
      end
      from public.exchange_rates r
      where p_on is null or r.date <= p_on
      order by r.date desc, (r.source = 'BROU') desc
      limit 1
    ), w.usd_rate)
  end
  from public.weddings w
  where w.id = p_wedding;
$$;

-- Convierte entre USD y UYU con un tipo de cambio en pesos por dólar. null si hace falta y no hay.
create or replace function public.to_currency(p_amount numeric, p_from text, p_to text, p_rate numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_amount is null then null
    when p_from = p_to then p_amount
    when p_rate is null then null
    when p_from = 'USD' then p_amount * p_rate
    else p_amount / p_rate
  end;
$$;

-- Al marcar un pago como pagado se guarda la cotización de ese día, salvo que la carguen a mano.
-- Un pago pendiente no tiene tipo de cambio: si se desmarca, se borra y al volver a marcarlo
-- toma la del nuevo día.
create or replace function public.payment_fx_rate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.paid_at is null then
    new.fx_rate := null;
  elsif new.fx_rate is null then
    new.fx_rate := public.wedding_usd_rate(new.wedding_id, new.paid_at);
  end if;
  return new;
end;
$$;

create trigger payment_fx_rate
  before insert or update of paid_at, fx_rate on public.payments
  for each row execute function public.payment_fx_rate();

-- Saldos: se suman paid_converted y remaining_converted, en la moneda de la boda.
create or replace view public.vendor_balances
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
    when v.total_amount is not null and v.total_amount > 0
         and coalesce(sum(p.amount) filter (where p.paid_at is not null), 0) >= v.total_amount then 'paid'
    else 'hired'
  end                                                         as status,
  -- Lo pagado, cada pago con su tipo de cambio (o el de hoy si no tiene).
  case
    when bool_or(p.paid_at is not null and p.converted is null) then null
    else coalesce(sum(p.converted) filter (where p.paid_at is not null), 0)
  end                                                         as paid_converted,
  -- Lo que resta, con el tipo de cambio de hoy.
  public.to_currency(
    greatest(v.total_amount - coalesce(sum(p.amount) filter (where p.paid_at is not null), 0), 0),
    v.currency, w.currency, r.rate
  )                                                           as remaining_converted
from public.vendors v
join public.weddings w on w.id = v.wedding_id
cross join lateral (select public.wedding_usd_rate(v.wedding_id) as rate) r
left join lateral (
  select p.*, public.to_currency(p.amount, v.currency, w.currency, coalesce(p.fx_rate, r.rate)) as converted
  from public.payments p
  where p.vendor_id = v.id
) p on true
group by v.id, w.id, r.rate;

-- Comprometido por rubro con la misma regla: pagado a su tipo de cambio, lo que resta al de hoy.
create or replace view public.category_status
with (security_invoker = true)
as
select
  c.id                                                    as category_id,
  c.wedding_id,
  c.name,
  c.need,
  c.budget_estimate,
  c.position,
  count(v.id)                                             as vendor_count,
  count(v.id) filter (where v.stage = 'hired')            as hired_count,
  count(v.id) filter (where v.stage = 'quoting')          as quoting_count,
  count(v.id) filter (where v.stage = 'hired') > 0        as resolved,
  (c.need = 'needed' and count(v.id) filter (where v.stage = 'hired') = 0) as missing,
  case
    when bool_or(v.stage = 'hired' and (b.paid_converted is null
                 or (v.total_amount is not null and b.remaining_converted is null))) then null
    else coalesce(sum(b.paid_converted + coalesce(b.remaining_converted, 0)) filter (where v.stage = 'hired'), 0)
  end                                                     as committed
from public.categories c
left join public.vendors v on v.category_id = c.id
left join public.vendor_balances b on b.vendor_id = v.id
group by c.id;

grant select on public.vendor_balances, public.category_status to authenticated;

-- ---------------------------------------------------------------------------
-- Cada 3 horas, de lunes a viernes (hora UTC), la base llama a la Edge Function.
-- Necesita dos secretos en Vault que se cargan a mano (ver README):
--   project_url  = https://<ref>.supabase.co
--   cron_secret  = el mismo valor que el secreto CRON_SECRET de la función
-- Donde no hay pg_cron ni pg_net (por ejemplo, en los tests), no se programa nada.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule(
      'fetch-exchange-rate',
      '0 */3 * * 1-5',
      $cron$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
                 || '/functions/v1/fetch-exchange-rate',
          headers := jsonb_build_object(
            'content-type', 'application/json',
            'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 30000
        );
      $cron$
    );
  end if;
end;
$$;
