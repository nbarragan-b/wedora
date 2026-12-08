-- ============================================================================
-- Tareas: la boda arranca sin tareas y ve sugerencias por etapa
-- * Las bodas nuevas ya no crean tareas (los rubros sí). Las sugerencias viven en la app
--   (src/lib/taskSuggestions.ts), cada una con una key estable.
-- * tasks.suggestion_key: de qué sugerencia salió la tarea, así no se vuelve a sugerir. Una por boda.
-- * dismissed_suggestions: las sugerencias que descartaron (se pueden recuperar).
-- * Bodas que ya existían: las tareas sembradas que nadie tocó se borran y vuelven a ser sugerencias.
--   Las que alguien marcó, editó o creó a mano se quedan, con su suggestion_key si coinciden.
-- ============================================================================

alter table public.tasks
  add column suggestion_key text check (length(suggestion_key) between 1 and 60),
  -- Restricción común (no índice parcial) para que "agregar todas" pueda ignorar las que otro ya agregó.
  -- Las tareas propias tienen suggestion_key null y no chocan entre sí.
  add constraint tasks_suggestion_key_unique unique (wedding_id, suggestion_key);

create table public.dismissed_suggestions (
  wedding_id    uuid not null references public.weddings (id) on delete cascade,
  key           text not null check (length(key) between 1 and 60),
  dismissed_at  timestamptz not null default now(),
  primary key (wedding_id, key)
);

alter table public.dismissed_suggestions enable row level security;
create policy "miembros leen" on public.dismissed_suggestions
  for select to authenticated using (public.is_member(wedding_id));
create policy "miembros descartan" on public.dismissed_suggestions
  for insert to authenticated with check (public.is_member(wedding_id));
create policy "miembros recuperan" on public.dismissed_suggestions
  for delete to authenticated using (public.is_member(wedding_id));
revoke all on public.dismissed_suggestions from anon, authenticated;
grant select, insert, delete on public.dismissed_suggestions to authenticated;

alter publication supabase_realtime add table public.dismissed_suggestions;

-- Datos iniciales: solo los rubros.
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

  perform set_config('app.skip_activity_log', 'off', true);
end;
$$;
revoke execute on function public.seed_wedding_defaults(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Bodas que ya existían. Las sugerencias (las mismas keys que src/lib/taskSuggestions.ts):
-- ---------------------------------------------------------------------------
create temporary table task_suggestions (key text primary key, title text not null unique);
insert into task_suggestions (key, title) values
  ('set-date', 'Fijar la fecha'),
  ('total-budget', 'Definir el presupuesto total'),
  ('guest-list-draft', 'Armar la lista preliminar de invitados'),
  ('book-venue', 'Reservar el salón'),
  ('venue-questions', 'Preguntar al salón qué incluye y si permite bebida propia'),
  ('hire-catering', 'Elegir y contratar el catering'),
  ('civil-registry', 'Reservar fecha en el Registro Civil y ver requisitos'),
  ('hire-photo-video', 'Contratar foto y video'),
  ('hire-dj', 'Contratar DJ, sonido e iluminación'),
  ('decor-flowers', 'Definir ambientación y flores'),
  ('save-the-date', 'Mandar el save the date'),
  ('outfits', 'Elegir el vestuario'),
  ('cake-sweets', 'Elegir torta y mesa dulce'),
  ('rings', 'Encargar las alianzas'),
  ('hair-makeup', 'Contratar peinado y maquillaje'),
  ('gift-registry', 'Armar lista de regalos o cuenta para regalos'),
  ('send-invitations', 'Mandar invitaciones y links de confirmación'),
  ('key-songs', 'Elegir las canciones de los momentos clave'),
  ('final-tasting', 'Degustación final y menú definitivo'),
  ('floor-plan', 'Cargar el plano del salón'),
  ('close-rsvps', 'Cerrar confirmados y menús especiales'),
  ('seating-plan', 'Armar la distribución de mesas'),
  ('timeline-to-vendors', 'Pasar el cronograma del día a los proveedores'),
  ('pay-balances', 'Pagar saldos a proveedores'),
  ('final-meeting', 'Reunión final con la planner y los proveedores'),
  ('payment-envelopes', 'Preparar sobres de pago y kit de emergencia');

-- Ni el borrado ni las keys ensucian el historial.
select set_config('app.skip_activity_log', 'on', true);

-- Sembrada = se creó junto con la boda (misma transacción: mismo created_at) y con un título de la lista.
-- Nadie la tocó = sin hacer, sin notas, sin fecha y sin cambios desde que se creó. Un cambio hecho por una
-- migración (por ejemplo, el de responsables) no cuenta: no tiene autor en el historial.
delete from public.tasks t
using public.weddings w, task_suggestions s
where w.id = t.wedding_id
  and s.title = t.title
  and t.created_at = w.created_at
  and t.done_at is null
  and t.notes is null
  and t.due_date is null
  and (
    t.updated_at = t.created_at
    or not exists (
      select 1 from public.activity_log l
      where l.table_name = 'tasks' and l.row_id = t.id and l.action = 'update' and l.actor is not null
    )
  );

-- Las que quedan y coinciden con una sugerencia (por el título) se marcan: así no se vuelven a sugerir.
-- Si hay dos con el mismo título en una boda, la más vieja.
update public.tasks t
set suggestion_key = m.key
from (
  select distinct on (t2.wedding_id, s.key) t2.id, s.key
  from public.tasks t2
  join task_suggestions s on s.title = t2.title
  order by t2.wedding_id, s.key, t2.created_at, t2.id
) m
where t.id = m.id;

select set_config('app.skip_activity_log', 'off', true);
drop table task_suggestions;
