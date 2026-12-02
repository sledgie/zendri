-- Table privileges for signed-in users.
-- This project doesn't auto-grant new tables to the API roles, so grant exactly
-- what the RLS policies in 20261202000000_init.sql expect. `anon` gets nothing.

grant usage on schema public to authenticated;

-- families: created only via create_family(); members can rename.
grant select on public.families to authenticated;
grant update (name) on public.families to authenticated;

-- profiles: created by the signup trigger; users edit only display fields
-- (column grant already given in the init migration).
grant select on public.profiles to authenticated;

grant select, insert, update, delete on public.files       to authenticated;
grant select, insert, update, delete on public.file_shares to authenticated;
grant select, insert, update, delete on public.share_links to authenticated;
grant select, insert, delete         on public.favorites   to authenticated;
grant select, insert, update, delete on public.albums      to authenticated;
grant select, insert, delete         on public.album_files to authenticated;

-- Functions: only signed-in users may call them.
revoke execute on function public.create_family(text)  from public, anon;
revoke execute on function public.my_family_id()       from public, anon;
revoke execute on function public.can_view_file(uuid)  from public, anon;
revoke execute on function public.can_edit_file(uuid)  from public, anon;
revoke execute on function public.owns_file(uuid)      from public, anon;
grant  execute on function public.create_family(text)  to authenticated;
grant  execute on function public.my_family_id()       to authenticated;
grant  execute on function public.can_view_file(uuid)  to authenticated;
grant  execute on function public.can_edit_file(uuid)  to authenticated;
grant  execute on function public.owns_file(uuid)      to authenticated;
