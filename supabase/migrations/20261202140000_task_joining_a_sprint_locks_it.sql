-- #442 DB-9: a Task can no longer join a Sprint that is being closed.
--
-- tasks_sprint_guard and tasks_sprint_insert_guard read the Sprint's state
-- without a lock. The foreign key on tasks.sprint_id takes only FOR KEY SHARE,
-- which does not block close_sprint's UPDATE of the Sprint row. So a Task
-- added while the Sprint was being closed saw the old 'active' state, passed the
-- guard, and committed after the close. It ended up in a Closed Sprint that did
-- not count it as completed, hidden from the Board, the Backlog and the
-- Sprint report. The same race let a Task join between start_sprint's
-- Commitment snapshot and its commit, and stay in a Canceled Sprint.
--
-- Now both guards first take FOR SHARE on the Sprint row, then read it.
-- start_sprint, close_sprint and cancel_sprint take FOR UPDATE on the same row,
-- so the two serialize:
--   * a lifecycle RPC in progress: the guard waits for it to commit, then reads
--     the new state and refuses a Closed or Canceled Sprint;
--   * a Task joining first: the RPC waits for that transaction, then sees the
--     Task as a member (Commitment, completion, Carryover).
--
-- The lock is taken in lock_sprint_for_task_membership (security definer):
-- FOR SHARE under the caller's role would also need the sprints UPDATE policy
-- (Manager+), and a Contributor adding a Subtask to the Parent's Sprint does not
-- pass it. The helper returns nothing. The guards still read the Sprint under
-- the caller's RLS, as before. In READ COMMITTED each statement in a trigger
-- function takes a new snapshot, so the read after the lock sees the state the
-- lock waited for.

create or replace function public.lock_sprint_for_task_membership(p_sprint_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.sprints as s
  where s.id = p_sprint_id
  for share;
end;
$$;

revoke all on function public.lock_sprint_for_task_membership(uuid) from public, anon;
grant execute on function public.lock_sprint_for_task_membership(uuid) to authenticated, service_role;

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
    -- Waits for a close / start / cancel in progress, then holds the Sprint's
    -- state until this transaction ends. The read below sees the result.
    perform public.lock_sprint_for_task_membership(new.sprint_id);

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

  -- Waits for a close / start / cancel in progress, then holds the Sprint's
  -- state until this transaction ends. The read below sees the result.
  perform public.lock_sprint_for_task_membership(new.sprint_id);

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

revoke all on function public.tasks_sprint_guard() from public;
revoke all on function public.tasks_sprint_insert_guard() from public;
