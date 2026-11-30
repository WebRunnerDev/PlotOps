-- #421: a Contributor can add a Subtask to a Parent Task that is in a Sprint.
--
-- create_subtask and set_task_parent (security invoker, Contributor+) put the
-- new Subtask into the Parent's Draft / Active Sprint, but the Sprint guards
-- required Manager+ for any membership change, and the Scope-change event for an
-- Active Sprint was written under the caller's role, which the sprint_events
-- insert policy also limits to Manager+.
--
-- - The guards let a Task join a Sprint without Manager+ only while it becomes a
--   Subtask (insert with parent_id, or parent_id changes) and the Sprint is its
--   Parent's current Sprint. Every other membership or order change stays Manager+.
-- - On a Board move the guard cleared Sprint membership, so set_task_parent from
--   another Board dropped the Parent's Sprint for every Role. A Task that becomes
--   a Subtask keeps its Parent's Sprint on the Parent's Board.
-- - tasks_sprint_scope_events runs as security definer: it records the change the
--   caller just made to the row, after the guards accepted it.

create or replace function public.is_parent_task_sprint(
  p_parent_id uuid,
  p_sprint_id uuid
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks as parent
    where parent.id = p_parent_id
      and parent.archived_at is null
      and parent.sprint_id = p_sprint_id
  );
$$;

revoke all on function public.is_parent_task_sprint(uuid, uuid) from public;
grant execute on function public.is_parent_task_sprint(uuid, uuid) to authenticated;

create or replace function public.tasks_sprint_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  sprint_board_id uuid;
  sprint_state text;
  sprint_completed uuid[];
  follows_parent_sprint boolean :=
    new.parent_id is not null
    and new.parent_id is distinct from old.parent_id
    and new.sprint_id is not null
    and new.sprint_id is distinct from old.sprint_id
    and public.is_parent_task_sprint(new.parent_id, new.sprint_id);
begin
  if new.board_id is distinct from old.board_id and not follows_parent_sprint then
    new.sprint_id := null;
    new.sprint_position := null;
    return new;
  end if;

  if new.sprint_id is not distinct from old.sprint_id
     and new.sprint_position is not distinct from old.sprint_position then
    return new;
  end if;

  -- Archive transition clears membership in tasks_archive_guard.
  if old.archived_at is null and new.archived_at is not null then
    return new;
  end if;

  if not follows_parent_sprint
     and not public.can_manage_board(coalesce(new.project_id, old.project_id)) then
    raise exception 'Only managers can change sprint membership'
      using errcode = '42501';
  end if;

  if new.sprint_id is not null then
    select s.board_id, s.state, s.completed_task_ids
    into sprint_board_id, sprint_state, sprint_completed
    from public.sprints as s
    where s.id = new.sprint_id;

    if sprint_board_id is null then
      raise exception 'Sprint not found'
        using errcode = '23503';
    end if;

    if sprint_board_id is distinct from new.board_id then
      raise exception 'Task sprint must belong to the same board'
        using errcode = '23514';
    end if;

    if sprint_state not in ('draft', 'active')
       and not (
         sprint_state = 'closed'
         and new.id = any (coalesce(sprint_completed, '{}'::uuid[]))
       ) then
      raise exception 'Tasks can only join draft or active sprints'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.tasks_sprint_insert_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  sprint_board_id uuid;
  sprint_state text;
begin
  if new.sprint_id is null then
    return new;
  end if;

  if not (
       new.parent_id is not null
       and public.is_parent_task_sprint(new.parent_id, new.sprint_id)
     )
     and not public.can_manage_board(new.project_id) then
    raise exception 'Only managers can change sprint membership'
      using errcode = '42501';
  end if;

  select s.board_id, s.state
  into sprint_board_id, sprint_state
  from public.sprints as s
  where s.id = new.sprint_id;

  if sprint_board_id is null then
    raise exception 'Sprint not found'
      using errcode = '23503';
  end if;

  if sprint_board_id is distinct from new.board_id then
    raise exception 'Task sprint must belong to the same board'
      using errcode = '23514';
  end if;

  if sprint_state not in ('draft', 'active') then
    raise exception 'Tasks can only join draft or active sprints'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

alter function public.tasks_sprint_scope_events() security definer;

revoke all on function public.tasks_sprint_guard() from public;
revoke all on function public.tasks_sprint_insert_guard() from public;
revoke all on function public.tasks_sprint_scope_events() from public;
