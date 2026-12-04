-- Live Translate (Stage 2): browser sessions, translation sessions, video records,
-- bookmarks and translation history.
--
-- Every row belongs to one user (user_id = auth.uid()). Row-level security enforces that
-- each family member sees and changes only their own rows; the Live Translate API talks to
-- the database AS the signed-in user, so these policies are the authorisation layer.
-- No raw audio is stored anywhere.

-- ───────────────────────── Tables ─────────────────────────

create table public.lt_browser_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name              text not null default 'Browser' check (char_length(name) between 1 and 120),
  device            text not null default 'web' check (device in ('desktop', 'web')),
  status            text not null default 'active' check (status in ('active', 'closed')),
  created_at        timestamptz not null default now(),
  last_activity_at  timestamptz not null default now()
);
create index lt_browser_sessions_user_idx on public.lt_browser_sessions (user_id, status);

create table public.lt_translation_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source_type     text not null check (source_type in ('local', 'server', 'browser', 'stream', 'microphone')),
  source_id       text not null check (char_length(source_id) between 1 and 500),
  source_title    text not null default '' check (char_length(source_title) <= 300),
  original_lang   text not null check (original_lang ~ '^[a-z]{2,3}$'),
  target_lang     text not null check (target_lang ~ '^[a-z]{2,3}$'),
  subtitle_mode   text not null default 'dual' check (subtitle_mode in ('original', 'translated', 'dual', 'side', 'floating', 'transcript')),
  status          text not null default 'created' check (status in ('created', 'starting', 'active', 'paused', 'ended', 'failed')),
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  ended_at        timestamptz,
  check (ended_at is null or started_at is null or ended_at >= started_at)
);
create index lt_translation_sessions_user_idx on public.lt_translation_sessions (user_id, created_at desc);
create index lt_translation_sessions_active_idx on public.lt_translation_sessions (status) where status in ('starting', 'active', 'paused');

create table public.lt_videos (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source          text not null check (source in ('local', 'server')),
  file_name       text not null check (char_length(file_name) between 1 and 255),
  -- An authorised reference, never a raw local path:
  --   desktop-file:<opaque id>   a file on the desktop computer (resolved only by that app)
  --   family-file:<files.id>     a file stored on the Family Cloud
  storage_ref     text not null check (storage_ref ~ '^(desktop-file|family-file):[A-Za-z0-9_-]{1,64}$'),
  server_file_id  uuid references public.files (id) on delete cascade,
  duration_sec    double precision check (duration_sec is null or duration_sec >= 0),
  size_bytes      bigint check (size_bytes is null or size_bytes >= 0),
  mime_type       text check (mime_type is null or char_length(mime_type) <= 100),
  created_at      timestamptz not null default now(),
  last_opened_at  timestamptz,
  unique (user_id, storage_ref)
);

create table public.lt_bookmarks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url         text not null check (url ~ '^https?://' and char_length(url) <= 2048),
  title       text not null default '' check (char_length(title) <= 300),
  created_at  timestamptz not null default now(),
  unique (user_id, url)
);

create table public.lt_translation_history (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id      uuid references public.lt_translation_sessions (id) on delete set null,
  video_title     text not null default '' check (char_length(video_title) <= 300),
  source_type     text not null check (source_type in ('local', 'server', 'browser', 'stream', 'microphone')),
  original_lang   text not null,
  target_lang     text not null,
  duration_sec    double precision not null default 0 check (duration_sec >= 0),
  status          text not null check (status in ('completed', 'stopped', 'failed')),
  created_at      timestamptz not null default now(),
  unique (session_id)
);
create index lt_translation_history_user_idx on public.lt_translation_history (user_id, created_at desc);

-- ───────────────────────── Row-level security ─────────────────────────

alter table public.lt_browser_sessions     enable row level security;
alter table public.lt_translation_sessions enable row level security;
alter table public.lt_videos               enable row level security;
alter table public.lt_bookmarks            enable row level security;
alter table public.lt_translation_history  enable row level security;

create policy lt_browser_sessions_own on public.lt_browser_sessions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy lt_translation_sessions_own on public.lt_translation_sessions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy lt_videos_own on public.lt_videos
  for all to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    -- A server video record may only point at a file this person can view.
    and (server_file_id is null or public.can_view_file(server_file_id))
  );
create policy lt_bookmarks_own on public.lt_bookmarks
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy lt_translation_history_own on public.lt_translation_history
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── Grants (this project doesn't auto-grant) ─────────────────────────

-- Updates are limited to the columns that may change; user_id and created_at never change.
grant select, insert, delete on public.lt_browser_sessions to authenticated;
grant update (name, status, last_activity_at) on public.lt_browser_sessions to authenticated;

grant select, insert, delete on public.lt_translation_sessions to authenticated;
grant update (original_lang, target_lang, subtitle_mode, status, started_at, ended_at) on public.lt_translation_sessions to authenticated;

grant select, insert, delete on public.lt_videos to authenticated;
grant update (file_name, duration_sec, size_bytes, mime_type, last_opened_at) on public.lt_videos to authenticated;

grant select, insert, delete on public.lt_bookmarks           to authenticated;
grant select, insert, delete on public.lt_translation_history to authenticated;
