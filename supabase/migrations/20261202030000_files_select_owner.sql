-- Fix: inserting a file with RETURNING (insert … select) failed RLS.
-- The select policy only called can_view_file(id), which looks the row up in the
-- table, and a row inserted by the same statement isn't visible to that lookup yet.
-- Checking owner_id on the row itself lets owners see their new rows immediately.

drop policy "view own or shared" on public.files;
create policy "view own or shared" on public.files
  for select to authenticated
  using (owner_id = auth.uid() or public.can_view_file(id));
