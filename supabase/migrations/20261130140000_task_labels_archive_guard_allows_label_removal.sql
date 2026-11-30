-- #420: a Label could not be deleted or moved while it was on an archived Task.
--
-- `task_labels_reject_if_archived` fired on every DELETE of a `task_labels`
-- row, including the CASCADE from `labels` and the link cleanup in
-- `move_project_label`. The archived Task still exists, so both raised
-- "Task is archived and cannot be modified" (and so could Project DELETE,
-- when its `labels` cascade ran before its `tasks` cascade).
--
-- A DELETE now skips the guard when the link is going away because of the
-- Label, not because someone edits the Task: the Label row is already gone
-- (CASCADE, same pattern as `tasks_require_archived_before_delete`), or it no
-- longer belongs to the Task's Project (`move_project_label`). Removing a live
-- Label of the same Project from an archived Task is still rejected, and
-- INSERT / UPDATE are guarded as before.

create or replace function public.task_labels_reject_if_archived()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (
    select 1
    from public.labels as l
    join public.tasks as t on t.project_id = l.project_id
    where l.id = old.label_id
      and t.id = old.task_id
  ) then
    return old;
  end if;

  perform public.assert_task_not_archived(coalesce(new.task_id, old.task_id));
  return coalesce(new, old);
end;
$$;

-- Move the Label first, then drop its links: by then the Label belongs to
-- another Project, so links on archived Tasks pass the guard above.
-- Otherwise the body is the one from 20260731182504_move_project_label_rpc.sql.
create or replace function public.move_project_label(
  p_label_id uuid,
  p_target_project_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source_project uuid;
  label_name text;
begin
  select l.project_id, l.name into source_project, label_name
  from public.labels as l
  where l.id = p_label_id;

  if source_project is null then
    raise exception 'Label not found'
      using errcode = 'P0002';
  end if;

  if source_project = p_target_project_id then
    return;
  end if;

  if not public.is_project_owner(source_project) then
    raise exception 'Only project owners can move labels'
      using errcode = '42501';
  end if;

  if not public.is_project_owner(p_target_project_id) then
    raise exception 'Only project owners can move labels into a project'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.projects as p
    where p.id = p_target_project_id
  ) is not true then
    raise exception 'Target project not found'
      using errcode = 'P0002';
  end if;

  update public.labels as l
  set project_id = p_target_project_id
  where l.id = p_label_id;

  delete from public.task_labels
  where label_id = p_label_id;
end;
$$;

revoke all on function public.move_project_label(uuid, uuid) from public;
grant execute on function public.move_project_label(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
