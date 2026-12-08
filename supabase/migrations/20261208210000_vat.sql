-- ============================================================================
-- IVA en los precios
-- * vendors.quoted_amount: el precio tal como lo pasó el proveedor.
-- * vendors.vat_mode: 'included' (ya incluido) | 'plus' (se suma) | 'none' (no cobra IVA).
-- * vendors.vat_rate: 22 (básica) o 10 (mínima: comida, hotelería).
-- * vendors.total_amount pasa a ser calculado (trigger): siempre con IVA. Las vistas, el
--   presupuesto y el calendario lo siguen usando como antes.
-- ============================================================================

alter table public.vendors
  add column quoted_amount numeric(12, 2) check (quoted_amount >= 0),
  add column vat_mode text not null default 'included' check (vat_mode in ('included', 'plus', 'none')),
  add column vat_rate numeric(4, 2) not null default 22 check (vat_rate in (10, 22));

-- Los proveedores que ya existen: el precio cotizado es el total y el IVA ya está incluido,
-- así ningún total cambia. Sin ensuciar el historial.
select set_config('app.skip_activity_log', 'on', true);
update public.vendors set quoted_amount = total_amount, vat_mode = 'included';
select set_config('app.skip_activity_log', 'off', true);

create or replace function public.compute_vendor_total()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Una versión vieja de la app manda solo total_amount: se toma como precio con IVA incluido.
  if tg_op = 'INSERT' then
    if new.quoted_amount is null and new.total_amount is not null then
      new.quoted_amount := new.total_amount;
      new.vat_mode := 'included';
    end if;
  elsif new.total_amount is distinct from old.total_amount
        and new.quoted_amount is not distinct from old.quoted_amount
        and new.vat_mode is not distinct from old.vat_mode
        and new.vat_rate is not distinct from old.vat_rate then
    new.quoted_amount := new.total_amount;
    new.vat_mode := 'included';
  end if;

  new.total_amount := case
    when new.vat_mode = 'plus' then round(new.quoted_amount * (1 + new.vat_rate / 100), 2)
    else new.quoted_amount
  end;
  return new;
end;
$$;

create trigger compute_vendor_total
  before insert or update on public.vendors
  for each row execute function public.compute_vendor_total();
