-- #444 CL-4: "Move to another Board" is one transaction.
--
-- The client moved the Task, then each Subtask, then (Manager+) put them into a
-- Sprint on the target Board, one request each. A refused step (the Sprint was
-- closed or canceled in the meantime, a Done gate, a column deleted) left part
-- of the tree on the new Board, outside the chosen Sprint, and the user saw
-- "Could not move the task".
--
-- move_task_tree_to_board does the same steps in one transaction, so a refused
-- step (Sprint not open, a Done gate, a missing column, a Board outside the
-- Project, the Role, a Subtask left out) leaves every Task where it was:
--   1. the Sprint, when one is given, must be Draft / Active on the target
--      Board — checked before anything moves;
--   2. the Task, then each listed Subtask, moves to its column on the target
--      Board, at the end of that column. The Sprint guard clears Sprint
--      membership on the Board move, as before;
--   3. with a Sprint, the moved Tasks join it at the end, in that order. The
--      Sprint guard still requires Manager+ for that (CONTEXT.md: Task).
-- The caller remaps each Subtask's column (CONTEXT.md: Task, Board move remaps
-- status) and passes it. Only active Subtasks of the Task can be listed, each
-- once, and every active Subtask on the Task's (source) Board must be listed:
-- a caller whose list is stale is refused and refetches, so no Subtask stays
-- behind. Subtasks already on another Board stay where they are. Only `tasks`
-- rows change: Git links stay keyed by Task (ADR 0035). Activity,
-- Notifications and Scope changes come from the triggers, as for any Board
-- move (ADR 0039).

create or replace function public.move_task_tree_to_board(
  p_task_id uuid,
  p_target_board_id uuid,
  p_target_status text,
  p_subtasks jsonb default '[]'::jsonb,
  p_target_sprint_id uuid default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_board_project uuid;
  v_sprint_board uuid;
  v_sprint_state text;
  v_moves jsonb;
  v_move jsonb;
  v_move_id uuid;
  v_move_status text;
  v_position integer;
  v_sprint_position integer;
begin
  if p_subtasks is null or jsonb_typeof(p_subtasks) <> 'array' then
    raise exception 'p_subtasks must be a JSON array'
      using errcode = 'P0001';
  end if;

  select *
    into v_task
  from public.tasks as t
  where t.id = p_task_id
    and t.archived_at is null;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(v_task.project_id) then
    raise exception 'Only Contributor+ can move Tasks to another Board'
      using errcode = '42501';
  end if;

  select b.project_id
    into v_board_project
  from public.boards as b
  where b.id = p_target_board_id;

  if v_board_project is distinct from v_task.project_id then
    raise exception 'Target Board not found'
      using errcode = 'P0002';
  end if;

  if p_target_sprint_id is not null then
    select s.board_id, s.state
      into v_sprint_board, v_sprint_state
    from public.sprints as s
    where s.id = p_target_sprint_id;

    if v_sprint_board is distinct from p_target_board_id
       or v_sprint_state not in ('draft', 'active') then
      raise exception 'Target Sprint must be a Draft or Active Sprint on the destination Board'
        using errcode = '23514';
    end if;
  end if;

  if p_target_status is null then
    raise exception 'Target status is required'
      using errcode = 'P0001';
  end if;

  v_moves := jsonb_build_array(
    jsonb_build_object('id', p_task_id, 'status', p_target_status)
  ) || p_subtasks;

  if exists (
    select 1
    from jsonb_array_elements(v_moves) as m (item)
    group by m.item ->> 'id'
    having count(*) > 1
  ) then
    raise exception 'A Task is listed more than once'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.tasks as t
    where t.parent_id = p_task_id
      and t.board_id = v_task.board_id
      and t.archived_at is null
      and not exists (
        select 1
        from jsonb_array_elements(p_subtasks) as m (item)
        where m.item ->> 'id' = t.id::text
      )
  ) then
    raise exception 'Every Subtask on the source Board must move with the Task'
      using errcode = 'P0001';
  end if;

  for v_move in select * from jsonb_array_elements(v_moves)
  loop
    v_move_id := (v_move ->> 'id')::uuid;
    v_move_status := v_move ->> 'status';

    if v_move_id is null or v_move_status is null then
      raise exception 'Each Subtask requires id and status'
        using errcode = 'P0001';
    end if;

    if v_move_id <> p_task_id and not exists (
      select 1
      from public.tasks as t
      where t.id = v_move_id
        and t.parent_id = p_task_id
        and t.archived_at is null
    ) then
      raise exception 'Task is not a Subtask of this Task'
        using errcode = 'P0001';
    end if;

    if not exists (
      select 1
      from public.board_columns as c
      where c.board_id = p_target_board_id
        and c.id = v_move_status
    ) then
      raise exception 'Target column is not on the destination Board'
        using errcode = 'P0001';
    end if;

    select coalesce(max(t.position), -1) + 1
      into v_position
    from public.tasks as t
    where t.board_id = p_target_board_id
      and t.status = v_move_status
      and t.archived_at is null;

    update public.tasks as t
    set
      board_id = p_target_board_id,
      position = v_position,
      sprint_id = null,
      sprint_position = null,
      status = v_move_status
    where t.id = v_move_id;
  end loop;

  if p_target_sprint_id is null then
    return;
  end if;

  select coalesce(max(t.sprint_position), -1)
    into v_sprint_position
  from public.tasks as t
  where t.sprint_id = p_target_sprint_id
    and t.archived_at is null;

  for v_move in select * from jsonb_array_elements(v_moves)
  loop
    v_sprint_position := v_sprint_position + 1;

    update public.tasks as t
    set
      sprint_id = p_target_sprint_id,
      sprint_position = v_sprint_position
    where t.id = (v_move ->> 'id')::uuid;
  end loop;
end;
$$;

revoke all on function public.move_task_tree_to_board(uuid, uuid, text, jsonb, uuid) from public;
revoke all on function public.move_task_tree_to_board(uuid, uuid, text, jsonb, uuid) from anon;
grant execute on function public.move_task_tree_to_board(uuid, uuid, text, jsonb, uuid) to authenticated;
