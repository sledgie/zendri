-- Editing a file in place (the PDF editor's Save): the agent writes the new contents over the
-- file, updates its size, and files the previous contents in the Recycle Bin as a new row that
-- is inserted already deleted. The activity feed should say "edited", not "created … deleted".

alter table public.activity drop constraint activity_action_check;
alter table public.activity add constraint activity_action_check check (action in (
  'file_created', 'file_renamed', 'file_trashed', 'file_restored', 'file_edited',
  'family_created', 'family_renamed', 'member_removed'));

create or replace function public.log_file_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parent_name text;
  act text;
begin
  select name into parent_name from public.files where id = new.parent_id;
  if tg_op = 'INSERT' then
    -- A previous version saved straight into the Recycle Bin: not news.
    if new.deleted_at is not null then return null; end if;
    act := 'file_created';
  elsif old.deleted_at is null and new.deleted_at is not null then
    if new.trashed_with is not null then return null; end if;
    act := 'file_trashed';
  elsif old.deleted_at is not null and new.deleted_at is null then
    if old.trashed_with is not null then return null; end if;
    act := 'file_restored';
  elsif new.name is distinct from old.name then
    act := 'file_renamed';
  elsif new.kind <> 'folder' and new.deleted_at is null and new.size is distinct from old.size then
    act := 'file_edited';
  else
    return null;
  end if;
  insert into public.activity (family_id, actor_id, action, file_id, file_kind, target_name, old_name, place)
  values (new.family_id, coalesce(auth.uid(), new.owner_id), act, new.id, new.kind, new.name,
          case when act = 'file_renamed' then old.name end, parent_name);
  return null;
end $$;
