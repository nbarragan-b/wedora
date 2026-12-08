-- ============================================================================
-- Rubros: "qué falta contratar" depende de lo que marca cada boda.
-- * categories.required (sí/no) pasa a need: needed | optional | not_needed.
-- * vendors.kind: 'own' = "Lo resolvemos nosotros" (sin contacto, con monto y pagos).
-- * Un rubro con proveedores no se puede borrar: primero se mueven a otro.
-- ============================================================================

alter table public.categories
  add column need text not null default 'optional' check (need in ('needed', 'optional', 'not_needed'));
update public.categories set need = case when required then 'needed' else 'optional' end;

drop view public.category_status;
alter table public.categories drop column required;
alter table public.categories add constraint categories_name_length check (length(trim(name)) between 1 and 60);

alter table public.vendors
  add column kind text not null default 'vendor' check (kind in ('vendor', 'own'));

-- Antes, borrar un rubro dejaba a sus proveedores "sin rubro". Ahora la base lo impide.
-- NO ACTION (no RESTRICT): al borrar la boda entera, el borrado en cascada sigue funcionando.
alter table public.vendors drop constraint vendors_category_id_wedding_id_fkey;
alter table public.vendors add constraint vendors_category_id_wedding_id_fkey
  foreign key (category_id, wedding_id) references public.categories (id, wedding_id);

-- Estado de cada rubro.
-- resolved: hay alguien contratado (o un gasto propio). missing: hace falta y no está resuelto.
-- committed: lo contratado, en la moneda de la boda. Es null si hay montos en la otra moneda
-- y no hay tipo de cambio, para no sumar mal.
create view public.category_status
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
    when count(v.id) filter (
      where v.stage = 'hired' and v.total_amount is not null
        and v.currency <> w.currency and w.usd_rate is null
    ) > 0 then null
    else coalesce(sum(
      v.total_amount * case
        when v.currency = w.currency then 1
        when v.currency = 'USD' then w.usd_rate
        else 1 / w.usd_rate
      end
    ) filter (where v.stage = 'hired'), 0)
  end                                                     as committed
from public.categories c
join public.weddings w on w.id = c.wedding_id
left join public.vendors v on v.category_id = c.id
group by c.id, w.id;

-- Datos iniciales: los mismos rubros, con need en vez de required.
create or replace function public.seed_wedding_defaults(p_wedding uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.skip_activity_log', 'on', true);

  insert into public.categories (wedding_id, name, need, position)
  select p_wedding, c.name, c.need, c.position
  from (values
    ('Salón', 'needed', 1), ('Catering', 'needed', 2), ('Bebida', 'optional', 3),
    ('Foto y video', 'needed', 4), ('Música y DJ', 'needed', 5), ('Ambientación y flores', 'optional', 6),
    ('Vestuario', 'optional', 7), ('Belleza', 'optional', 8), ('Invitaciones', 'optional', 9),
    ('Torta y mesa dulce', 'optional', 10), ('Alianzas', 'optional', 11), ('Ceremonia y Registro Civil', 'optional', 12),
    ('Transporte', 'optional', 13), ('Otros', 'optional', 14)
  ) as c (name, need, position);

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
revoke execute on function public.seed_wedding_defaults(uuid) from public, anon, authenticated;

grant select on public.category_status to authenticated;
