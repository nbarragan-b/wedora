-- ============================================================================
-- Estados más simples
-- * Proveedor: un solo estado (Cotizando, Reservado, Pagado, Descartado).
--   "Contratado, sin seña" y "Señado" pasan a ser "Reservado"; lo que resta se muestra aparte.
-- * Si se registra un pago ya pagado de un proveedor que estaba cotizando, pasa solo a contratado.
-- * Responsable de tareas: nombre 1, nombre 2, la planner o nadie (null).
-- ============================================================================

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
  end                                                         as status
from public.vendors v
left join public.payments p on p.vendor_id = v.id
group by v.id;

create or replace function public.hire_on_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.paid_at is not null then
    update public.vendors
    set stage = 'hired'
    where id = new.vendor_id and wedding_id = new.wedding_id and stage = 'quoting';
  end if;
  return null;
end;
$$;

create trigger hire_on_payment
  after insert or update of paid_at on public.payments
  for each row execute function public.hire_on_payment();

-- Responsables: 'couple' y 'all' ("los novios", "los tres") pasan a sin asignar.
alter table public.tasks drop constraint tasks_assignee_check;
alter table public.tasks alter column assignee drop not null;
alter table public.tasks alter column assignee drop default;
update public.tasks set assignee = null where assignee in ('couple', 'all');
alter table public.tasks add constraint tasks_assignee_check check (assignee in ('a', 'b', 'planner'));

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

  -- null = sin asignar; las reparten ustedes.
  insert into public.tasks (wedding_id, title, stage, assignee, position)
  select p_wedding, t.title, t.stage, t.assignee, t.position
  from (values
    ('Fijar la fecha', '12m', null, 1),
    ('Definir el presupuesto total', '12m', null, 2),
    ('Armar la lista preliminar de invitados', '12m', null, 3),
    ('Reservar el salón', '12m', null, 4),
    ('Preguntar al salón qué incluye y si permite bebida propia', '12m', 'planner', 5),
    ('Elegir y contratar el catering', '12m', 'planner', 6),
    ('Reservar fecha en el Registro Civil y ver requisitos', '9m', null, 1),
    ('Contratar foto y video', '9m', null, 2),
    ('Contratar DJ, sonido e iluminación', '9m', 'planner', 3),
    ('Definir ambientación y flores', '9m', 'planner', 4),
    ('Mandar el save the date', '9m', null, 5),
    ('Elegir el vestuario', '6m', null, 1),
    ('Elegir torta y mesa dulce', '6m', null, 2),
    ('Encargar las alianzas', '6m', null, 3),
    ('Contratar peinado y maquillaje', '6m', null, 4),
    ('Armar lista de regalos o cuenta para regalos', '6m', null, 5),
    ('Mandar invitaciones y links de confirmación', '3m', null, 1),
    ('Elegir las canciones de los momentos clave', '3m', null, 2),
    ('Degustación final y menú definitivo', '3m', null, 3),
    ('Cargar el plano del salón', '3m', 'planner', 4),
    ('Cerrar confirmados y menús especiales', '1m', null, 1),
    ('Armar la distribución de mesas', '1m', null, 2),
    ('Pasar el cronograma del día a los proveedores', '1m', 'planner', 3),
    ('Pagar saldos a proveedores', '1w', null, 1),
    ('Reunión final con la planner y los proveedores', '1w', null, 2),
    ('Preparar sobres de pago y kit de emergencia', '1w', 'planner', 3)
  ) as t (title, stage, assignee, position);

  perform set_config('app.skip_activity_log', 'off', true);
end;
$$;
revoke execute on function public.seed_wedding_defaults(uuid) from public, anon, authenticated;
