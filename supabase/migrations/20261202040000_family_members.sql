-- Family member list and removal.

-- Members of the caller's family, with emails (which live in auth.users).
create function public.family_members()
returns table (
  id uuid, full_name text, display_name text, role_title text,
  avatar_from text, avatar_to text, email text, joined_at timestamptz, is_organizer boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.display_name, p.role_title, p.avatar_from, p.avatar_to,
         u.email::text, p.created_at, (f.created_by = p.id)
  from public.profiles p
  join auth.users u on u.id = p.id
  join public.families f on f.id = p.family_id
  where p.family_id = public.my_family_id()
  order by (f.created_by = p.id) desc, p.created_at
$$;

-- Remove someone from the caller's family. Only the family's organizer (its creator)
-- can do this, and not to themselves. The member's files stay in the family (owned by
-- them, visible to nobody else) until the organizer decides what to do with them;
-- shares to and from them are removed.
create function public.remove_family_member(member uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare fam uuid := public.my_family_id();
begin
  if fam is null then raise exception 'not in a family'; end if;
  if not exists (select 1 from public.families where id = fam and created_by = auth.uid()) then
    raise exception 'only the family organizer can remove members';
  end if;
  if member = auth.uid() then raise exception 'you can''t remove yourself'; end if;
  if not exists (select 1 from public.profiles where id = member and family_id = fam) then
    raise exception 'that person isn''t in your family';
  end if;

  delete from public.file_shares s using public.files f
   where s.file_id = f.id and f.family_id = fam and (s.member_id = member or f.owner_id = member);
  delete from public.favorites v using public.files f
   where v.file_id = f.id and f.family_id = fam and v.user_id = member;
  update public.profiles set family_id = null where id = member;
end $$;

revoke execute on function public.family_members() from public, anon;
revoke execute on function public.remove_family_member(uuid) from public, anon;
grant  execute on function public.family_members() to authenticated;
grant  execute on function public.remove_family_member(uuid) to authenticated;

-- Files belong to a family: once someone leaves (family_id cleared), they lose access
-- to the files they had there, including their own.
drop policy "view own or shared" on public.files;
create policy "view own or shared" on public.files
  for select to authenticated
  using (family_id = public.my_family_id() and (owner_id = auth.uid() or public.can_view_file(id)));

drop policy "edit own or edit-shared" on public.files;
create policy "edit own or edit-shared" on public.files
  for update to authenticated
  using (family_id = public.my_family_id() and public.can_edit_file(id))
  with check (family_id = public.my_family_id() and (parent_id is null or public.can_edit_file(parent_id)));

drop policy "owner deletes" on public.files;
create policy "owner deletes" on public.files
  for delete to authenticated
  using (family_id = public.my_family_id() and owner_id = auth.uid());
