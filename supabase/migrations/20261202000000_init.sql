-- HOMEROOM — initial schema
-- Supabase stores accounts and file METADATA only. File contents live on the
-- owner's local drive; `files.storage_path` records where.

-- ───────────────────────── Tables ─────────────────────────

create table public.families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- One row per signed-up user (created automatically by trigger below).
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  family_id     uuid references public.families (id) on delete set null,
  full_name     text not null default '',
  display_name  text not null default '',
  role_title    text not null default '',          -- e.g. "Parent", "Student"
  avatar_from   text not null default '#4f8cff',   -- avatar gradient colours
  avatar_to     text not null default '#2f5fe0',
  created_at    timestamptz not null default now()
);

create table public.files (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families (id) on delete cascade,
  owner_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  parent_id       uuid references public.files (id) on delete cascade,  -- null = root
  name            text not null check (char_length(name) between 1 and 255),
  kind            text not null check (kind in ('folder','pdf','xlsx','docx','pptx','txt','image','video','zip','other')),
  size            bigint not null default 0 check (size >= 0),
  storage_path    text,                     -- path on the local drive; null for folders
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_opened_at  timestamptz,
  deleted_at      timestamptz,              -- non-null = in Recycle Bin
  check (parent_id is distinct from id)
);
create index files_parent_idx on public.files (parent_id);
create index files_owner_idx  on public.files (owner_id);
create index files_family_idx on public.files (family_id);

-- Sharing a folder shares everything inside it.
create table public.file_shares (
  file_id     uuid not null references public.files (id) on delete cascade,
  member_id   uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('view','edit')),
  created_at  timestamptz not null default now(),
  primary key (file_id, member_id)
);
create index file_shares_member_idx on public.file_shares (member_id);

create table public.share_links (
  id          uuid primary key default gen_random_uuid(),
  file_id     uuid not null unique references public.files (id) on delete cascade,
  token       text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  access      text not null default 'view' check (access in ('view','edit')),
  expires_at  timestamptz,
  views       integer not null default 0,
  enabled     boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Stars are per person.
create table public.favorites (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  file_id     uuid not null references public.files (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, file_id)
);

create table public.albums (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null references public.families (id) on delete cascade,
  owner_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 120),
  description    text not null default '',
  cover_file_id  uuid references public.files (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.album_files (
  album_id  uuid not null references public.albums (id) on delete cascade,
  file_id   uuid not null references public.files (id) on delete cascade,
  added_at  timestamptz not null default now(),
  primary key (album_id, file_id)
);

-- ───────────────────────── Triggers ─────────────────────────

-- Create a profile when someone signs up.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger files_touch_updated_at
  before update on public.files
  for each row execute function public.touch_updated_at();

-- ───────────────────────── Access helpers ─────────────────────────
-- SECURITY DEFINER so they can read across RLS without recursion.

create function public.my_family_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.profiles where id = auth.uid()
$$;

-- Can the current user see this file? Owner, or shared on it or any ancestor folder.
create function public.can_view_file(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with recursive chain as (
    select id, parent_id, owner_id, 0 as depth from public.files where id = fid
    union all
    select f.id, f.parent_id, f.owner_id, c.depth + 1
    from public.files f join chain c on f.id = c.parent_id
    where c.depth < 64
  )
  select exists (
    select 1 from chain c
    where c.owner_id = auth.uid()
       or exists (select 1 from public.file_shares s where s.file_id = c.id and s.member_id = auth.uid())
  )
$$;

-- Can the current user change this file? Owner, or an 'edit' share on it or any ancestor.
create function public.can_edit_file(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with recursive chain as (
    select id, parent_id, owner_id, 0 as depth from public.files where id = fid
    union all
    select f.id, f.parent_id, f.owner_id, c.depth + 1
    from public.files f join chain c on f.id = c.parent_id
    where c.depth < 64
  )
  select exists (
    select 1 from chain c
    where c.owner_id = auth.uid()
       or exists (select 1 from public.file_shares s
                  where s.file_id = c.id and s.member_id = auth.uid() and s.role = 'edit')
  )
$$;

create function public.owns_file(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.files where id = fid and owner_id = auth.uid())
$$;

-- Create a family and make the caller its first member.
create function public.create_family(family_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if (select family_id from public.profiles where id = auth.uid()) is not null then
    raise exception 'already in a family';
  end if;
  insert into public.families (name, created_by) values (family_name, auth.uid()) returning id into fid;
  update public.profiles set family_id = fid where id = auth.uid();
  return fid;
end $$;

-- ───────────────────────── Row-level security ─────────────────────────

alter table public.families    enable row level security;
alter table public.profiles    enable row level security;
alter table public.files       enable row level security;
alter table public.file_shares enable row level security;
alter table public.share_links enable row level security;
alter table public.favorites   enable row level security;
alter table public.albums      enable row level security;
alter table public.album_files enable row level security;

-- families: members read; creator renames. Creation goes through create_family().
create policy "family members read" on public.families
  for select to authenticated using (id = public.my_family_id());
create policy "creator updates" on public.families
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());

-- profiles: see yourself and your family; edit only your own display fields.
create policy "read self and family" on public.profiles
  for select to authenticated using (id = auth.uid() or family_id = public.my_family_id());
create policy "update self" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (full_name, display_name, role_title, avatar_from, avatar_to) on public.profiles to authenticated;

-- files
create policy "view own or shared" on public.files
  for select to authenticated using (public.can_view_file(id));
create policy "create in own family" on public.files
  for insert to authenticated with check (
    owner_id = auth.uid()
    and family_id = public.my_family_id()
    and (parent_id is null or public.can_edit_file(parent_id))
  );
create policy "edit own or edit-shared" on public.files
  for update to authenticated
  using (public.can_edit_file(id))
  with check (family_id = public.my_family_id() and (parent_id is null or public.can_edit_file(parent_id)));
create policy "owner deletes" on public.files
  for delete to authenticated using (owner_id = auth.uid());

-- file_shares: anyone who can see the file sees who it's shared with; the owner manages
-- shares, and only with members of their own family.
create policy "view shares" on public.file_shares
  for select to authenticated using (public.can_view_file(file_id));
create policy "owner adds shares" on public.file_shares
  for insert to authenticated with check (
    public.owns_file(file_id)
    and member_id in (select id from public.profiles where family_id = public.my_family_id())
  );
create policy "owner changes shares" on public.file_shares
  for update to authenticated using (public.owns_file(file_id)) with check (public.owns_file(file_id));
create policy "owner removes shares" on public.file_shares
  for delete to authenticated using (public.owns_file(file_id));

-- share_links: owner only (public link access will be a separate function later).
create policy "owner manages links" on public.share_links
  for all to authenticated using (public.owns_file(file_id)) with check (public.owns_file(file_id));

-- favorites: your own stars, on files you can see.
create policy "own favorites read" on public.favorites
  for select to authenticated using (user_id = auth.uid());
create policy "own favorites add" on public.favorites
  for insert to authenticated with check (user_id = auth.uid() and public.can_view_file(file_id));
create policy "own favorites remove" on public.favorites
  for delete to authenticated using (user_id = auth.uid());

-- albums: the family sees them; the owner manages them.
create policy "family reads albums" on public.albums
  for select to authenticated using (family_id = public.my_family_id());
create policy "owner creates albums" on public.albums
  for insert to authenticated with check (owner_id = auth.uid() and family_id = public.my_family_id());
create policy "owner edits albums" on public.albums
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes albums" on public.albums
  for delete to authenticated using (owner_id = auth.uid());

-- album_files: visible if you can see both the album and the file; album owner manages.
create policy "read album items" on public.album_files
  for select to authenticated using (
    public.can_view_file(file_id)
    and exists (select 1 from public.albums a where a.id = album_id and a.family_id = public.my_family_id())
  );
create policy "album owner adds" on public.album_files
  for insert to authenticated with check (
    public.can_view_file(file_id)
    and exists (select 1 from public.albums a where a.id = album_id and a.owner_id = auth.uid())
  );
create policy "album owner removes" on public.album_files
  for delete to authenticated using (
    exists (select 1 from public.albums a where a.id = album_id and a.owner_id = auth.uid())
  );
