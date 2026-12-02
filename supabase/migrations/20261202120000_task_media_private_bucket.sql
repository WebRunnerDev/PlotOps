-- BUG-170 (SEC-6): task-media is a private bucket.
-- A public bucket serves /object/public/task-media/... to anyone holding the
-- URL, so a removed member, or anyone the description HTML reached, kept
-- opening a Team's screenshots forever. The app now renders images through
-- short-lived signed URLs, which Storage issues only to callers that pass
-- "task_media_select_project_members" (a member of the Task's Project).
--
-- Stored description / comment HTML keeps its old /object/public/ URLs: the
-- client recognises both that form and the new /object/authenticated/ one, so
-- no rows are rewritten (a rewrite would fire Activity and notifications).

update storage.buckets
set public = false
where id = 'task-media';

-- ---------------------------------------------------------------------------
-- Orphaned media: files whose Task no longer exists (deleted directly, or with
-- its Board / Project / Team). Storage refuses SQL deletes, so a scheduled job
-- (.github/workflows/task-media-gc.yml) lists them here and removes them
-- through the Storage API with the service role.
-- ---------------------------------------------------------------------------

create or replace function public.task_media_orphan_paths(p_limit integer default 500)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects as o
  where o.bucket_id = 'task-media'
    -- An upload lands in a folder of an existing Task, so a young file is
    -- never an orphan; the grace period covers the Task-delete race.
    and o.created_at < now() - interval '1 hour'
    and not exists (
      select 1
      from public.tasks as t
      where t.id = public.task_media_path_task_id(o.name)
    )
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

revoke all on function public.task_media_orphan_paths(integer)
  from public, anon, authenticated;
grant execute on function public.task_media_orphan_paths(integer) to service_role;
