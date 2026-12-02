-- Folder creation support.

-- Names become real file/folder names on a Windows drive: forbid path separators,
-- characters Windows rejects, "." / "..", and trailing dots/spaces.
alter table public.files add constraint files_name_safe check (
  name !~ '[\\/:*?"<>|[:cntrl:]]'
  and name not in ('.', '..')
  and name !~ '[. ]$'
);

-- The chain from a file up to its root folder (depth 0 = the file itself).
-- Used by the agent to work out where a file lives on disk. Returns nothing
-- unless the caller can see the file.
create function public.file_ancestry(fid uuid)
returns table (id uuid, parent_id uuid, name text, kind text, owner_id uuid, deleted_at timestamptz, depth int)
language sql stable security definer set search_path = '' as $$
  with recursive chain as (
    select f.id, f.parent_id, f.name, f.kind, f.owner_id, f.deleted_at, 0 as depth
    from public.files f
    where f.id = fid and public.can_view_file(fid)
    union all
    select f.id, f.parent_id, f.name, f.kind, f.owner_id, f.deleted_at, c.depth + 1
    from public.files f join chain c on f.id = c.parent_id
    where c.depth < 64
  )
  select * from chain order by depth
$$;

revoke execute on function public.file_ancestry(uuid) from public, anon;
grant  execute on function public.file_ancestry(uuid) to authenticated;
