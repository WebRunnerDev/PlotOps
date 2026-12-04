-- #442 DB-5: linking a Task as a Subtask keeps what it can.
--
-- set_task_parent (20260828131909) always put the Task into the first column of
-- the Parent's Board, even when it was already on that Board, and always set
-- its Sprint to the Parent's open Sprint or none. So a Task In Progress went
-- back to To Do, and a Task in a Sprint under a Parent in the Backlog left its
-- Sprint. For a Contributor that last case failed outright: the Sprint guard
-- refuses a Sprint membership change below Manager+.
--
-- Now set_task_parent keeps what it can:
--   * status: the Parent's Board column with the same id and name, else the
--     same name (case-insensitive), else the same id, else the first column
--     (the order ADR 0037 maps a status from another Board by). A Task already
--     on the Parent's Board keeps its column;
--   * position: kept when neither Board nor status changes, else the end of
--     the column;
--   * Sprint: the Parent's Draft / Active Sprint, if any (unchanged, #421).
--     Otherwise a Task already on the Parent's Board keeps its own Sprint. A
--     Task from another Board leaves its Sprint: Sprints are per Board (ADR
--     0008), and the Sprint guard clears it on any Board move.
--
-- MCP create_task with parent_id was two calls (create_task, then
-- set_task_parent), so a refused link left a root Task behind. create_task now
-- takes parent_id in p_options and links the new Task in the same transaction:
-- if the link is refused, nothing is created. The Task is still inserted on
-- p_board_id first, so a board_id other than the Parent's Board records a Board
-- move right after creation, as the two calls did.

create or replace function public.set_task_parent(
  p_child_id uuid,
  p_parent_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_child public.tasks%rowtype;
  v_parent public.tasks%rowtype;
  v_status text;
  v_position integer;
  v_sprint_id uuid;
  v_sprint_position integer;
begin
  select *
    into v_child
  from public.tasks as t
  where t.id = p_child_id
    and t.archived_at is null;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if v_child.parent_id is not null then
    raise exception 'Task already has a Parent Task'
      using errcode = 'P0001';
  end if;

  select *
    into v_parent
  from public.tasks as t
  where t.id = p_parent_id
    and t.archived_at is null;

  if not found then
    raise exception 'Parent Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(v_parent.project_id) then
    raise exception 'Only editors can link a Subtask'
      using errcode = '42501';
  end if;

  -- The Parent's Board column with the same id and name, else the same name,
  -- else the same id, else the first column.
  select target.id
    into v_status
  from public.board_columns as target
  left join public.board_columns as source
    on source.board_id = v_child.board_id
   and source.id = v_child.status
  where target.board_id = v_parent.board_id
  order by
    (
      target.id = v_child.status
      and lower(btrim(target.name)) = lower(btrim(source.name))
    ) desc nulls last,
    (lower(btrim(target.name)) = lower(btrim(source.name))) desc nulls last,
    (target.id = v_child.status) desc,
    target.position
  limit 1;

  if v_status is null then
    raise exception 'Board has no columns'
      using errcode = 'P0001';
  end if;

  if v_child.board_id = v_parent.board_id and v_child.status = v_status then
    v_position := v_child.position;
  else
    select coalesce(max(t.position), -1) + 1
      into v_position
    from public.tasks as t
    where t.board_id = v_parent.board_id
      and t.status = v_status
      and t.archived_at is null;
  end if;

  v_sprint_id := null;
  if v_parent.sprint_id is not null then
    select s.id
      into v_sprint_id
    from public.sprints as s
    where s.id = v_parent.sprint_id
      and s.state in ('draft', 'active');
  end if;

  if v_sprint_id is null and v_child.board_id = v_parent.board_id then
    -- No open Sprint to follow: stay where the Task is.
    v_sprint_id := v_child.sprint_id;
    v_sprint_position := v_child.sprint_position;
  elsif v_sprint_id is not distinct from v_child.sprint_id then
    v_sprint_position := v_child.sprint_position;
  elsif v_sprint_id is not null then
    select coalesce(max(t.sprint_position), -1) + 1
      into v_sprint_position
    from public.tasks as t
    where t.sprint_id = v_sprint_id
      and t.archived_at is null;
  end if;

  update public.tasks as t
  set
    board_id = v_parent.board_id,
    parent_id = v_parent.id,
    position = v_position,
    sprint_id = v_sprint_id,
    sprint_position = case
      when v_sprint_id is null then null
      else v_sprint_position
    end,
    status = v_status
  where t.id = v_child.id;

  insert into public.activity_log (
    task_id,
    project_id,
    user_id,
    action,
    metadata
  )
  values
    (
      v_parent.id,
      v_parent.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'subtask',
            'from', null,
            'to', jsonb_build_object('key', v_child.task_key)
          )
        )
      )
    ),
    (
      v_child.id,
      v_child.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'parent',
            'from', null,
            'to', jsonb_build_object('key', v_parent.task_key)
          )
        )
      )
    );
end;
$$;

revoke all on function public.set_task_parent(uuid, uuid) from public;
grant execute on function public.set_task_parent(uuid, uuid) to authenticated;

-- create_task: unchanged except for p_options.parent_id (20261103084757).

create or replace function public.create_task(
  p_board_id uuid,
  p_title text,
  p_options jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  options jsonb := coalesce(p_options, '{}'::jsonb);
  v_board public.boards%rowtype;
  v_title text;
  v_status text;
  v_task_type public.task_type;
  v_priority text;
  v_assignee uuid;
  v_auto_assign boolean;
  v_people integer;
  v_sprint_id uuid;
  v_sprint_position integer;
  v_position integer;
  v_description text;
  v_epic_id uuid;
  v_epic_color text;
  v_parent_id uuid;
  v_id uuid;
begin
  v_title := btrim(coalesce(p_title, ''));
  if v_title = '' then
    raise exception 'Task title is required'
      using errcode = 'P0001';
  end if;
  if char_length(v_title) > 255 then
    raise exception 'Task title must be at most 255 characters'
      using errcode = 'P0001';
  end if;

  select *
    into v_board
  from public.boards as b
  where b.id = p_board_id;

  if not found then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if options ? 'project_id'
     and nullif(btrim(options ->> 'project_id'), '') is not null
     and v_board.project_id <> (options ->> 'project_id')::uuid then
    raise exception 'Board does not belong to project'
      using errcode = 'P0001';
  end if;

  if not public.can_create_tasks(v_board.project_id) then
    raise exception 'Only managers can create tasks'
      using errcode = '42501';
  end if;

  if options ? 'status' then
    v_status := nullif(btrim(options ->> 'status'), '');
  end if;

  if v_status is null then
    select bc.id
      into v_status
    from public.board_columns as bc
    where bc.board_id = p_board_id
    order by bc.position
    limit 1;
  else
    if not exists (
      select 1
      from public.board_columns as bc
      where bc.board_id = p_board_id
        and bc.id = v_status
    ) then
      raise exception 'Column is not on this board'
        using errcode = 'P0001';
    end if;
  end if;

  if v_status is null then
    raise exception 'Board has no columns'
      using errcode = 'P0001';
  end if;

  if options ? 'task_type' and nullif(btrim(options ->> 'task_type'), '') is not null then
    v_task_type := (options ->> 'task_type')::public.task_type;
  elsif v_board.default_task_type in ('bug', 'story', 'task') then
    v_task_type := v_board.default_task_type::public.task_type;
  else
    v_task_type := 'task'::public.task_type;
  end if;

  if options ? 'priority' then
    v_priority := nullif(btrim(options ->> 'priority'), '');
  else
    v_priority := 'medium';
  end if;

  if options ? 'assignee_id' then
    v_assignee := nullif(btrim(options ->> 'assignee_id'), '')::uuid;
  else
    v_auto_assign := coalesce(v_board.auto_assign_to_creator, false);
    if v_auto_assign then
      select
        (case when t.owner_id is not null then 1 else 0 end)
        + (
          select count(*)::integer
          from public.team_members as m
          where m.team_id = t.id
        )
        into v_people
      from public.teams as t
      where t.id = public.project_team_id(v_board.project_id);

      if v_people = 1 then
        v_assignee := (select auth.uid());
      end if;
    end if;
  end if;

  if options ? 'sprint_id' and nullif(btrim(options ->> 'sprint_id'), '') is not null then
    v_sprint_id := (options ->> 'sprint_id')::uuid;
    if not exists (
      select 1
      from public.sprints as s
      where s.id = v_sprint_id
        and s.board_id = p_board_id
        and s.state in ('draft', 'active')
    ) then
      raise exception 'Sprint is not an open sprint on this board'
        using errcode = 'P0001';
    end if;

    select coalesce(max(t.sprint_position), -1) + 1
      into v_sprint_position
    from public.tasks as t
    where t.sprint_id = v_sprint_id
      and t.archived_at is null;
  end if;

  if options ? 'description' then
    v_description := options ->> 'description';
    if v_description is not null and char_length(v_description) > 131072 then
      raise exception 'Task description is too long'
        using errcode = 'P0001';
    end if;
  end if;

  if v_task_type = 'epic' then
    if options ? 'epic_color' then
      v_epic_color := nullif(btrim(options ->> 'epic_color'), '');
    end if;
  elsif options ? 'epic_id' then
    v_epic_id := nullif(btrim(options ->> 'epic_id'), '')::uuid;
  end if;

  if options ? 'parent_id' then
    v_parent_id := nullif(btrim(options ->> 'parent_id'), '')::uuid;
  end if;

  select coalesce(max(t.position), -1) + 1
    into v_position
  from public.tasks as t
  where t.board_id = p_board_id
    and t.status = v_status
    and t.archived_at is null;

  insert into public.tasks (
    assignee_id,
    author_id,
    board_id,
    description,
    epic_color,
    epic_id,
    position,
    priority,
    project_id,
    sprint_id,
    sprint_position,
    status,
    task_type,
    title
  )
  values (
    v_assignee,
    (select auth.uid()),
    p_board_id,
    v_description,
    v_epic_color,
    v_epic_id,
    v_position,
    v_priority,
    v_board.project_id,
    v_sprint_id,
    v_sprint_position,
    v_status,
    v_task_type,
    v_title
  )
  returning id into v_id;

  -- Same transaction: a refused link rolls back the new Task too.
  if v_parent_id is not null then
    perform public.set_task_parent(v_id, v_parent_id);
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_task(uuid, text, jsonb) from public;
revoke all on function public.create_task(uuid, text, jsonb) from anon;
grant execute on function public.create_task(uuid, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
