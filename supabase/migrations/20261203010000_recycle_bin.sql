-- Recycle Bin: deleting a folder moves the whole subtree to the bin in one go.
-- The item the user deleted has trashed_with = null; everything inside it records
-- trashed_with = <that item's id>, so it can be restored (or listed) as one group.

alter table public.files add column trashed_with uuid;
create index files_trashed_with_idx on public.files (trashed_with) where trashed_with is not null;

-- Move a file/folder and everything inside it to the Recycle Bin.
-- SECURITY INVOKER: the caller's RLS policies decide what they may change.
create function public.trash_file(fid uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare ts timestamptz := now();
begin
  update public.files set deleted_at = ts, trashed_with = null
   where id = fid and deleted_at is null;
  if not found then raise exception 'file not found, already deleted, or not yours to delete'; end if;

  with recursive inner_items as (
    select id from public.files where parent_id = fid
    union all
    select f.id from public.files f join inner_items i on f.parent_id = i.id
  )
  update public.files set deleted_at = ts, trashed_with = fid
   where id in (select id from inner_items) and deleted_at is null;
end $$;

-- Bring a deleted item (and what was deleted with it) back, into new_parent under new_name.
create function public.restore_file(fid uuid, new_parent uuid, new_name text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.files set deleted_at = null, trashed_with = null, parent_id = new_parent, name = new_name
   where id = fid and deleted_at is not null and trashed_with is null;
  if not found then raise exception 'not in the Recycle Bin'; end if;
  update public.files set deleted_at = null, trashed_with = null where trashed_with = fid;
end $$;

revoke execute on function public.trash_file(uuid) from public, anon;
revoke execute on function public.restore_file(uuid, uuid, text) from public, anon;
grant  execute on function public.trash_file(uuid) to authenticated;
grant  execute on function public.restore_file(uuid, uuid, text) to authenticated;

-- Activity: log only the item the user acted on, not every file inside a deleted folder.
-- Trash/restore are checked before rename because a restore may also rename.
create or replace function public.log_file_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parent_name text;
  act text;
begin
  select name into parent_name from public.files where id = new.parent_id;
  if tg_op = 'INSERT' then
    act := 'file_created';
  elsif old.deleted_at is null and new.deleted_at is not null then
    if new.trashed_with is not null then return null; end if;
    act := 'file_trashed';
  elsif old.deleted_at is not null and new.deleted_at is null then
    if old.trashed_with is not null then return null; end if;
    act := 'file_restored';
  elsif new.name is distinct from old.name then
    act := 'file_renamed';
  else
    return null;
  end if;
  insert into public.activity (family_id, actor_id, action, file_id, file_kind, target_name, old_name, place)
  values (new.family_id, coalesce(auth.uid(), new.owner_id), act, new.id, new.kind, new.name,
          case when act = 'file_renamed' then old.name end, parent_name);
  return null;
end $$;
