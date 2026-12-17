-- BUG-345: a Subtask created without a type takes its Parent's Board
-- default_task_type, as the Task drawer's Subtask type picker does (BUG-340)
-- and the Board settings hint says. Before, create_subtask fell back to 'task'
-- and create_task with parent_id to the default of the Board it was called
-- with, which is not where the Subtask lands when the Parent sits on another
-- Board.
--
-- Only the type fallback changes: both bodies are the latest definition
-- (20261210120000_exception_texts_name_roles.sql). create or replace keeps
-- grants and comments.

CREATE OR REPLACE FUNCTION public.create_subtask(p_parent_id uuid, p_title text, p_task_type public.task_type DEFAULT NULL::public.task_type, p_sprint_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_parent public.tasks%rowtype;
  v_status text;
  v_task_type public.task_type;
  v_position integer;
  v_sprint_id uuid;
  v_sprint_position integer;
  v_id uuid;
  v_key text;
  v_auto_assign boolean;
  v_people integer;
  v_assignee uuid;
begin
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
    raise exception 'Only Contributor+ can create Subtasks'
      using errcode = '42501';
  end if;

  if v_parent.parent_id is not null then
    raise exception 'A Subtask cannot have Subtasks'
      using errcode = 'P0001';
  end if;

  select bc.id
    into v_status
  from public.board_columns as bc
  where bc.board_id = v_parent.board_id
  order by bc.position
  limit 1;

  if v_status is null then
    raise exception 'Board has no columns'
      using errcode = 'P0001';
  end if;

  -- Without a type, the Parent's Board default (never 'epic': a check on
  -- boards refuses it).
  v_task_type := coalesce(
    p_task_type,
    (
      select b.default_task_type
      from public.boards as b
      where b.id = v_parent.board_id
    ),
    'task'::public.task_type
  );

  select coalesce(max(t.position), -1) + 1
    into v_position
  from public.tasks as t
  where t.board_id = v_parent.board_id
    and t.status = v_status
    and t.archived_at is null;

  v_sprint_id := p_sprint_id;
  if v_sprint_id is null and v_parent.sprint_id is not null then
    select s.id
      into v_sprint_id
    from public.sprints as s
    where s.id = v_parent.sprint_id
      and s.state in ('draft', 'active');
  end if;

  if v_sprint_id is not null then
    select coalesce(max(t.sprint_position), -1) + 1
      into v_sprint_position
    from public.tasks as t
    where t.sprint_id = v_sprint_id
      and t.archived_at is null;
  end if;

  select b.auto_assign_to_creator
    into v_auto_assign
  from public.boards as b
  where b.id = v_parent.board_id;

  if coalesce(v_auto_assign, false) then
    select
      (case when t.owner_id is not null then 1 else 0 end)
      + (
        select count(*)::integer
        from public.team_members as m
        where m.team_id = t.id
      )
      into v_people
    from public.teams as t
    where t.id = public.project_team_id(v_parent.project_id);

    if v_people = 1 then
      v_assignee := (select auth.uid());
    end if;
  end if;

  insert into public.tasks (
    assignee_id,
    author_id,
    board_id,
    parent_id,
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
    v_parent.board_id,
    v_parent.id,
    v_position,
    'medium',
    v_parent.project_id,
    v_sprint_id,
    v_sprint_position,
    v_status,
    v_task_type,
    btrim(p_title)
  )
  returning id, task_key into v_id, v_key;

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
            'to', jsonb_build_object('key', v_key)
          )
        )
      )
    ),
    (
      v_id,
      v_parent.project_id,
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

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_task(p_board_id uuid, p_title text, p_options jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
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
  v_parent public.tasks%rowtype;
  v_parent_sprint_id uuid;
  v_board_id uuid := p_board_id;
  v_deadline date;
  v_deadline_text text;
  v_estimate integer;
  v_label_ids uuid[];
  v_id uuid;
  v_key text;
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

  if options ? 'parent_id' then
    v_parent_id := nullif(btrim(options ->> 'parent_id'), '')::uuid;
  end if;

  -- With parent_id this creates a Subtask: the right create_subtask checks.
  if v_parent_id is not null then
    if not public.can_edit_tasks(v_board.project_id) then
      raise exception 'Only Contributor+ can create Subtasks'
        using errcode = '42501';
    end if;
  elsif not public.can_create_tasks(v_board.project_id) then
    raise exception 'Only Manager+ can create Tasks'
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

  if options ? 'deadline' then
    v_deadline_text := nullif(btrim(options ->> 'deadline'), '');
    -- '::date' alone also reads 'tomorrow', 'epoch' or '05/12/2026'.
    if v_deadline_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Deadline must be a date in YYYY-MM-DD form'
        using errcode = 'P0001';
    end if;
    v_deadline := v_deadline_text::date;
  end if;

  if options ? 'estimate' and jsonb_typeof(options -> 'estimate') <> 'null' then
    if jsonb_typeof(options -> 'estimate') <> 'number'
       or (options ->> 'estimate') not in ('1', '2', '3', '5', '8', '13', '21') then
      raise exception 'Estimate must be one of 1, 2, 3, 5, 8, 13, 21'
        using errcode = 'P0001';
    end if;
    v_estimate := (options ->> 'estimate')::integer;
  end if;

  if options ? 'label_ids' and jsonb_typeof(options -> 'label_ids') <> 'null' then
    if jsonb_typeof(options -> 'label_ids') <> 'array' then
      raise exception 'label_ids must be an array of Label ids'
        using errcode = 'P0001';
    end if;
    select coalesce(array_agg(value::uuid), '{}'::uuid[])
      into v_label_ids
    from jsonb_array_elements_text(options -> 'label_ids');
  end if;

  -- A Subtask is inserted already linked (RLS lets a Contributor insert a
  -- Subtask, never a root Task), placed as set_task_parent places a Task
  -- linked under that Parent.
  if v_parent_id is not null then
    select *
      into v_parent
    from public.tasks as t
    where t.id = v_parent_id
      and t.archived_at is null;

    if not found then
      raise exception 'Parent Task not found'
        using errcode = 'P0002';
    end if;

    if v_parent.board_id <> p_board_id then
      v_status := public.parent_board_column(p_board_id, v_status, v_parent.board_id);

      if v_status is null then
        raise exception 'Board has no columns'
          using errcode = 'P0001';
      end if;

      -- Without a type, the default of the Parent's Board, where the
      -- Subtask lands, not of the Board it was asked for on.
      if nullif(btrim(options ->> 'task_type'), '') is null then
        select b.default_task_type
          into v_task_type
        from public.boards as b
        where b.id = v_parent.board_id;
      end if;
    end if;

    -- The Parent's Draft or Active Sprint; with none, the requested Sprint
    -- on the Parent's Board, and no Sprint from another Board.
    if v_parent.sprint_id is not null then
      select s.id
        into v_parent_sprint_id
      from public.sprints as s
      where s.id = v_parent.sprint_id
        and s.state in ('draft', 'active');
    end if;

    if v_parent_sprint_id is not null then
      v_sprint_id := v_parent_sprint_id;
    elsif v_parent.board_id <> p_board_id then
      v_sprint_id := null;
    end if;

    v_sprint_position := null;
    if v_sprint_id is not null then
      select coalesce(max(t.sprint_position), -1) + 1
        into v_sprint_position
      from public.tasks as t
      where t.sprint_id = v_sprint_id
        and t.archived_at is null;
    end if;

    v_board_id := v_parent.board_id;
  end if;

  select coalesce(max(t.position), -1) + 1
    into v_position
  from public.tasks as t
  where t.board_id = v_board_id
    and t.status = v_status
    and t.archived_at is null;

  insert into public.tasks (
    assignee_id,
    author_id,
    board_id,
    deadline,
    description,
    epic_color,
    epic_id,
    estimate,
    parent_id,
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
    v_board_id,
    v_deadline,
    v_description,
    v_epic_color,
    v_epic_id,
    v_estimate,
    v_parent_id,
    v_position,
    v_priority,
    v_board.project_id,
    v_sprint_id,
    v_sprint_position,
    v_status,
    v_task_type,
    v_title
  )
  returning id, task_key into v_id, v_key;

  if v_parent_id is not null then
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
              'to', jsonb_build_object('key', v_key)
            )
          )
        )
      ),
      (
        v_id,
        v_parent.project_id,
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
  end if;

  -- Same transaction: refused Labels roll back the new Task too.
  if cardinality(v_label_ids) > 0 then
    perform public.replace_task_labels(v_id, v_label_ids);
  end if;

  return v_id;
end;
$function$;
