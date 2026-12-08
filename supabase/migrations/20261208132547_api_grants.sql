-- El proyecto en la nube no expone solas las tablas nuevas a la API (auto_expose_new_tables apagado).
-- Sin estos permisos, alguien con sesión crea la boda (create_wedding tiene su grant) pero no la puede leer,
-- y la app se queda en bienvenida. RLS sigue decidiendo qué filas ve cada uno: todas las tablas la tienen.
-- anon no recibe nada: los invitados usan rsvp_get y rsvp_submit, que ya tienen su grant.

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Las políticas las llaman con el rol de quien consulta.
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, text) to authenticated;
grant execute on function public.file_wedding_id(text) to authenticated;

-- Lo mismo para las tablas que se creen más adelante.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
