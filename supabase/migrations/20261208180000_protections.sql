-- ============================================================================
-- Otras protecciones de datos
-- * categories.updated_at: los formularios guardan con control de edición simultánea
--   (update ... where updated_at = el que se leyó). Las demás tablas ya lo tenían.
-- * No se puede cambiar la moneda de un proveedor que ya tiene pagos: los montos quedarían mal.
-- ============================================================================

-- updated_at es la marca para detectar ediciones simultáneas (y la versión del RSVP):
-- tiene que cambiar en cada update, aunque dos caigan en el mismo instante del reloj.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := greatest(now(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

alter table public.categories
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
create trigger set_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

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
  end                                                     as committed,
  c.updated_at
from public.categories c
left join public.vendors v on v.category_id = c.id
left join public.vendor_balances b on b.vendor_id = v.id
group by c.id;

create or replace function public.lock_vendor_currency()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.payments p where p.vendor_id = new.id) then
    raise exception 'No se puede cambiar la moneda de un proveedor que ya tiene pagos'
      using errcode = 'P0001', hint = 'currency_locked';
  end if;
  return new;
end;
$$;

create trigger lock_vendor_currency
  before update of currency on public.vendors
  for each row
  when (new.currency is distinct from old.currency)
  execute function public.lock_vendor_currency();
