-- Family activity feed, written by triggers so every change is recorded no matter
-- which client made it. Users can only read it.

create table public.activity (
  id           bigint generated always as identity primary key,
  family_id    uuid not null references public.families (id) on delete cascade,
  actor_id     uuid references public.profiles (id) on delete set null,
  action       text not null check (action in (
                 'file_created', 'file_renamed', 'file_trashed', 'file_restored',
                 'family_created', 'family_renamed', 'member_removed')),
  file_id      uuid references public.files (id) on delete cascade,  -- purged file → its events go too
  file_kind    text,
  target_name  text not null,
  old_name     text,
  place        text,            -- parent folder name at the time; null = top of My Files
  subject_id   uuid references public.profiles (id) on delete set null,  -- e.g. the removed member
  created_at   timestamptz not null default now()
);
create index activity_family_recent_idx on public.activity (family_id, created_at desc);

alter table public.activity enable row level security;
-- File events are only visible to people who can see that file.
create policy "family reads activity" on public.activity
  for select to authenticated
  using (
    family_id = public.my_family_id()
    and (file_id is null or actor_id = auth.uid() or public.can_view_file(file_id))
  );
grant select on public.activity to authenticated;

-- ───────────── Writers ─────────────

create function public.log_file_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parent_name text;
  act text;
begin
  select name into parent_name from public.files where id = new.parent_id;
  if tg_op = 'INSERT' then
    act := 'file_created';
  elsif new.name is distinct from old.name then
    act := 'file_renamed';
  elsif old.deleted_at is null and new.deleted_at is not null then
    act := 'file_trashed';
  elsif old.deleted_at is not null and new.deleted_at is null then
    act := 'file_restored';
  else
    return null;
  end if;
  insert into public.activity (family_id, actor_id, action, file_id, file_kind, target_name, old_name, place)
  values (new.family_id, coalesce(auth.uid(), new.owner_id), act, new.id, new.kind, new.name,
          case when act = 'file_renamed' then old.name end, parent_name);
  return null;
end $$;

create trigger files_activity
  after insert or update on public.files
  for each row execute function public.log_file_activity();

create function public.log_family_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.activity (family_id, actor_id, action, target_name)
    values (new.id, new.created_by, 'family_created', new.name);
  elsif new.name is distinct from old.name then
    insert into public.activity (family_id, actor_id, action, target_name, old_name)
    values (new.id, coalesce(auth.uid(), new.created_by), 'family_renamed', new.name, old.name);
  end if;
  return null;
end $$;

create trigger families_activity
  after insert or update on public.families
  for each row execute function public.log_family_activity();

-- remove_family_member: same as before, plus an activity entry.
create or replace function public.remove_family_member(member uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  member_name text;
begin
  if fam is null then raise exception 'not in a family'; end if;
  if not exists (select 1 from public.families where id = fam and created_by = auth.uid()) then
    raise exception 'only the family organizer can remove members';
  end if;
  if member = auth.uid() then raise exception 'you can''t remove yourself'; end if;
  select coalesce(nullif(full_name, ''), nullif(display_name, ''), 'A member') into member_name
    from public.profiles where id = member and family_id = fam;
  if not found then raise exception 'that person isn''t in your family'; end if;

  delete from public.file_shares s using public.files f
   where s.file_id = f.id and f.family_id = fam and (s.member_id = member or f.owner_id = member);
  delete from public.favorites v using public.files f
   where v.file_id = f.id and f.family_id = fam and v.user_id = member;
  update public.profiles set family_id = null where id = member;

  insert into public.activity (family_id, actor_id, action, target_name, subject_id)
  values (fam, auth.uid(), 'member_removed', member_name, member);
end $$;

-- Trigger functions aren't meant to be called directly.
revoke execute on function public.log_file_activity() from public, anon, authenticated;
revoke execute on function public.log_family_activity() from public, anon, authenticated;

-- ───────────── Backfill what already exists ─────────────

insert into public.activity (family_id, actor_id, action, target_name, created_at)
select id, created_by, 'family_created', name, created_at from public.families;

insert into public.activity (family_id, actor_id, action, file_id, file_kind, target_name, place, created_at)
select f.family_id, f.owner_id, 'file_created', f.id, f.kind, f.name, p.name, f.created_at
from public.files f left join public.files p on p.id = f.parent_id;
