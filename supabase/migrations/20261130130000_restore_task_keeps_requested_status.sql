-- #419: restoring an archived Task kept its old status and dropped the one the
-- client asked for.
--
-- The restore branch of `tasks_archive_guard` did `new := old` and carried
-- over only `position`. The client picks the column to restore into and
-- computes `position` for it, so a different status left the Task with a
-- position from another column.
--
-- Now the restore keeps the requested status when it is a column on the
-- Task's Board, and otherwise keeps the old one: since #418 the old status
-- always names a live column, because deleting a column moves archived Tasks
-- too. A status change is still checked by `tasks_parent_done_guard` (it runs
-- after this trigger) and recorded by `tasks_record_status_change`.
--
-- The function body is the one from 20261105120000_multi_repo_schema.sql,
-- with only the restore branch changed.

create or replace function public.tasks_archive_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  was_archived boolean := old.archived_at is not null;
  will_archive boolean := new.archived_at is not null;
  is_archive_transition boolean := (not was_archived) and will_archive;
  is_restore_transition boolean := was_archived and (not will_archive);
  content_changed boolean;
  board_maintenance boolean;
  next_position integer;
  next_status text;
  restore_sprint_id uuid;
begin
  if is_archive_transition then
    if not public.can_delete_tasks(old.project_id) then
      raise exception 'Only managers can archive tasks'
        using errcode = '42501';
    end if;

    perform public.assert_parent_task_may_archive(old.id);

    next_position := new.position;
    new := old;
    new.position := next_position;
    new.archived_at := now();
    new.archived_by := (select auth.uid());
    new.sprint_id := null;
    new.sprint_position := null;
    return new;
  end if;

  if is_restore_transition then
    if not public.can_delete_tasks(old.project_id) then
      raise exception 'Only managers can restore tasks'
        using errcode = '42501';
    end if;

    next_position := new.position;
    next_status := new.status;
    new := old;
    new.position := next_position;
    -- The requested column, if the Board has it; otherwise the old one.
    if exists (
      select 1
      from public.board_columns as bc
      where bc.board_id = old.board_id
        and bc.id = next_status
    ) then
      new.status := next_status;
    end if;
    new.archived_at := null;
    new.archived_by := null;
    new.sprint_id := null;
    new.sprint_position := null;

    if old.parent_id is not null then
      select s.id
        into restore_sprint_id
      from public.tasks as parent
      join public.sprints as s
        on s.id = parent.sprint_id
      where parent.id = old.parent_id
        and parent.archived_at is null
        and s.state in ('draft', 'active');

      if restore_sprint_id is not null then
        new.sprint_id := restore_sprint_id;
        select coalesce(max(t.sprint_position), -1) + 1
          into new.sprint_position
        from public.tasks as t
        where t.sprint_id = restore_sprint_id
          and t.archived_at is null
          and t.id is distinct from old.id;
      end if;
    end if;

    return new;
  end if;

  if was_archived and will_archive then
    new.archived_at := old.archived_at;
    new.archived_by := old.archived_by;

    -- Git links live in task_git_links and are guarded there.
    content_changed :=
      new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.priority is distinct from old.priority
      or new.deadline is distinct from old.deadline
      or new.assignee_id is distinct from old.assignee_id
      or new.author_id is distinct from old.author_id
      or new.task_type is distinct from old.task_type
      or new.board_id is distinct from old.board_id
      or new.project_id is distinct from old.project_id
      or new.sprint_id is distinct from old.sprint_id
      or new.sprint_position is distinct from old.sprint_position;

    board_maintenance :=
      new.status is distinct from old.status
      or new.position is distinct from old.position;

    if content_changed then
      raise exception 'Task is archived and cannot be modified'
        using errcode = 'P0001';
    end if;

    if board_maintenance and not public.can_manage_board(old.project_id) then
      raise exception 'Task is archived and cannot be modified'
        using errcode = 'P0001';
    end if;

    return new;
  end if;

  new.archived_by := null;
  new.archived_at := null;
  return new;
end;
$$;
