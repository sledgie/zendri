-- Live sync: stream changes to `files` and `activity` to signed-in clients.
-- Supabase Realtime applies each table's RLS policies, so people only receive
-- changes to rows they're allowed to see.
alter publication supabase_realtime add table public.files, public.activity;
