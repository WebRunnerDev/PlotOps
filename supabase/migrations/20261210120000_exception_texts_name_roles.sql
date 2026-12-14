-- TASK-216 (#504, #505).
--
-- 1. Exception texts name Roles as CONTEXT.md does. "editor" is not a Role and
--    "managers" is narrower than the checks, which also let Admin and the
--    Owner through. Each text now names the least Role its check accepts:
--      can_edit_tasks                                → Contributor+
--      can_create_tasks, can_delete_tasks,
--      can_manage_board                              → Manager+
--      can_manage_team_members                       → Admin+
--      teams.owner_id, is_team_owner, is_project_owner → the Owner
--    Apart from (2)-(4), only the texts change: every body below is the
--    latest definition (pg_get_functiondef after all earlier migrations), so
--    no earlier fix is rolled back. pg_get_functiondef omits SECURITY INVOKER,
--    the default, so every function here states its mode
--    (scripts/function-security-check.test.ts). create or replace keeps
--    grants and comments.
--
-- 2. create_task with parent_id creates a Subtask, so it asks for the right to
--    create Subtasks (can_edit_tasks, Contributor+, as create_subtask) instead
--    of the right to create root Tasks (Manager+). It inserts the row already
--    linked (tasks_insert_subtasks lets a Contributor insert a Subtask, never
--    a root Task) and places it the way set_task_parent places a linked Task.
--
-- 3. The Estimate stays Manager+ on a new Task too: tasks_estimate_manager_guard
--    now fires on insert, so a Contributor's Subtask (through create_task or
--    straight into tasks) cannot carry one. System calls stay exempt.
--
-- 4. parent_board_column picks the Parent's Board column for both create_task
--    and set_task_parent, so the two place a Subtask the same way.

-- Where a Task from another Board lands on its Parent's Board (create_task
-- with parent_id, set_task_parent): the Parent's Board column with the same id
-- and name, else the same name, else the same id, else the first column; null
-- when that Board has no columns. Internal: no execute for anon.
create or replace function public.parent_board_column(
  p_source_board_id uuid,
  p_source_column_id text,
  p_parent_board_id uuid
)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select target.id
  from public.board_columns as target
  left join public.board_columns as source
    on source.board_id = p_source_board_id
   and source.id = p_source_column_id
  where target.board_id = p_parent_board_id
  order by
    (
      target.id = p_source_column_id
      and lower(btrim(target.name)) = lower(btrim(source.name))
    ) desc nulls last,
    (lower(btrim(target.name)) = lower(btrim(source.name))) desc nulls last,
    (target.id = p_source_column_id) desc,
    target.position
  limit 1;
$$;

revoke all on function public.parent_board_column(uuid, text, uuid) from public, anon;
grant execute on function public.parent_board_column(uuid, text, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.accept_team_invite(p_token text)
 RETURNS public.team_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  invite public.team_invites;
  caller uuid := (select auth.uid());
  caller_email text;
  member public.team_members;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  select * into invite
  from public.team_invites as i
  where i.token = p_token
  for update;

  if invite.id is null then
    raise exception 'Invite not found';
  end if;

  if invite.status = 'revoked' then
    raise exception 'Invite has been revoked';
  end if;

  if invite.status = 'accepted' then
    raise exception 'Invite already accepted';
  end if;

  if invite.expires_at is not null and invite.expires_at < now() then
    update public.team_invites
    set status = 'expired'
    where id = invite.id;
    raise exception 'Invite has expired';
  end if;

  if invite.status <> 'pending' then
    raise exception 'Invite is not pending';
  end if;

  if invite.kind = 'open' then
    if exists (
      select 1
      from public.teams as t
      where t.id = invite.team_id
        and t.owner_id = caller
    ) then
      raise exception 'Owner is already on this team';
    end if;

    if exists (
      select 1
      from public.team_members as m
      where m.team_id = invite.team_id
        and m.user_id = caller
    ) then
      raise exception 'Already a member of this team';
    end if;

    insert into public.team_members (team_id, user_id, role)
    values (invite.team_id, caller, invite.role)
    returning * into member;

    update public.team_invites
    set redeem_count = redeem_count + 1
    where id = invite.id;

    return member;
  end if;

  -- email kind (ADR 0003)
  select u.email into caller_email
  from auth.users as u
  where u.id = caller;

  if caller_email is null
     or invite.email is null
     or lower(caller_email) <> lower(invite.email) then
    raise exception 'Email does not match invite. Ask the Owner or an Admin to confirm.';
  end if;

  if public.is_team_owner(invite.team_id) then
    raise exception 'Owner is already on this team';
  end if;

  insert into public.team_members (team_id, user_id, role)
  values (invite.team_id, caller, invite.role)
  on conflict (team_id, user_id) do update
    set role = excluded.role
  returning * into member;

  update public.team_invites
  set
    status = 'accepted',
    accepted_by = caller
  where id = invite.id;

  return member;
end;
$function$;

CREATE OR REPLACE FUNCTION public.add_task_comment(p_task_id uuid, p_body text, p_parent_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_project uuid;
  v_archived timestamptz;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if v_body = '' then
    raise exception 'Comment body is required'
      using errcode = 'P0001';
  end if;
  if char_length(v_body) > 32768 then
    raise exception 'Comment body is too long'
      using errcode = 'P0001';
  end if;

  select t.project_id, t.archived_at
    into v_project, v_archived
  from public.tasks as t
  where t.id = p_task_id;

  if v_project is null then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if v_archived is not null then
    raise exception 'Task is archived and cannot be modified'
      using errcode = 'P0001';
  end if;

  if not public.can_edit_tasks(v_project) then
    raise exception 'Only Contributor+ can comment on Tasks'
      using errcode = '42501';
  end if;

  insert into public.task_comments (
    author_id,
    body,
    parent_id,
    project_id,
    task_id
  )
  values (
    (select auth.uid()),
    v_body,
    p_parent_id,
    v_project,
    p_task_id
  )
  returning id into v_id;

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.archive_tasks(p_task_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_project_id uuid;
  v_project_count integer;
  v_archived_ids uuid[] := '{}'::uuid[];
  v_phase_ids uuid[];
  v_count integer;
begin
  if p_task_ids is null or cardinality(p_task_ids) = 0 then
    raise exception 'p_task_ids must be a non-empty array'
      using errcode = 'P0001';
  end if;

  if cardinality(p_task_ids) > 100 then
    raise exception 'Cannot archive more than 100 tasks at once'
      using errcode = 'P0001';
  end if;

  select count(distinct t.project_id)::integer
    into v_project_count
  from public.tasks as t
  where t.id = any (p_task_ids);

  if v_project_count = 0 then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if v_project_count <> 1 then
    raise exception 'All tasks must belong to the same project'
      using errcode = 'P0001';
  end if;

  select t.project_id
    into v_project_id
  from public.tasks as t
  where t.id = any (p_task_ids)
  limit 1;

  if not public.can_delete_tasks(v_project_id) then
    raise exception 'Only Manager+ can archive Tasks'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.tasks as parent
    where parent.id = any (p_task_ids)
      and parent.archived_at is null
      and exists (
        select 1
        from public.tasks as child
        where child.parent_id = parent.id
          and child.archived_at is null
          and child.id <> all (p_task_ids)
      )
  ) then
    raise exception 'A Parent Task cannot be archived while Subtasks are still active'
      using errcode = 'P0001';
  end if;

  -- Phase 1: Subtasks in the batch (so Parent trigger sees them archived).
  with updated as (
    update public.tasks as t
    set archived_at = now()
    where t.id = any (p_task_ids)
      and t.parent_id is not null
      and t.archived_at is null
    returning t.id
  )
  select coalesce(array_agg(updated.id), '{}'::uuid[])
    into v_phase_ids
  from updated;

  v_archived_ids := v_archived_ids || v_phase_ids;

  -- Phase 2: remaining selected tasks (Parents and root Tasks).
  with updated as (
    update public.tasks as t
    set archived_at = now()
    where t.id = any (p_task_ids)
      and t.archived_at is null
    returning t.id
  )
  select coalesce(array_agg(updated.id), '{}'::uuid[])
    into v_phase_ids
  from updated;

  v_archived_ids := v_archived_ids || v_phase_ids;

  v_count := coalesce(cardinality(v_archived_ids), 0);

  if v_count > 0 then
    insert into public.activity_log (
      task_id,
      project_id,
      user_id,
      action,
      metadata
    )
    select
      archived_id,
      v_project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'archived',
            'from', false,
            'to', true
          )
        )
      )
    from unnest(v_archived_ids) as archived_id;
  end if;

  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.assert_task_epic_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_epic public.tasks%rowtype;
  v_parent_type public.task_type;
  v_type_changed boolean :=
    tg_op = 'UPDATE' and new.task_type is distinct from old.task_type;
  v_epic_changed boolean :=
    tg_op = 'INSERT' or new.epic_id is distinct from old.epic_id;
  v_parent_changed boolean :=
    tg_op = 'INSERT' or new.parent_id is distinct from old.parent_id;
begin
  -- Archived Tasks: Epic membership may only be cleared (FK set null on Epic delete).
  if tg_op = 'UPDATE'
     and old.archived_at is not null
     and new.archived_at is not null
     and (
       new.epic_color is distinct from old.epic_color
       or (v_epic_changed and new.epic_id is not null)
     ) then
    raise exception 'Task is archived and cannot be modified'
      using errcode = 'P0001';
  end if;

  -- Converting to / from Epic is Manager+ (root Epic insert is Manager+ via RLS).
  if v_type_changed
     and (new.task_type = 'epic' or old.task_type = 'epic')
     and not public.is_trusted_system_call()
     and not public.can_create_tasks(new.project_id) then
    raise exception 'Only Manager+ can create or convert Epics'
      using errcode = '42501';
  end if;

  if new.task_type = 'epic' then
    if new.parent_id is not null then
      raise exception 'An Epic cannot be a Subtask'
        using errcode = 'P0001';
    end if;

    if new.sprint_id is not null then
      raise exception 'An Epic cannot join a Sprint'
        using errcode = 'P0001';
    end if;

    if new.epic_id is not null then
      if v_type_changed and not v_epic_changed then
        -- A Story promoted to Epic leaves its former Epic.
        new.epic_id := null;
      else
        raise exception 'An Epic cannot belong to an Epic'
          using errcode = 'P0001';
      end if;
    end if;

    if v_type_changed
       and exists (
         select 1
         from public.tasks as child
         where child.parent_id = new.id
       ) then
      raise exception 'A Parent Task cannot become an Epic'
        using errcode = 'P0001';
    end if;

    -- Epic size is the rollup of its Tasks, never its own Estimate.
    new.estimate := null;
    return new;
  end if;

  new.epic_color := null;

  if v_type_changed
     and old.task_type = 'epic'
     and exists (
       select 1
       from public.tasks as member
       where member.epic_id = new.id
     ) then
    raise exception 'An Epic with Tasks cannot change type'
      using errcode = 'P0001';
  end if;

  if new.parent_id is not null and v_parent_changed then
    select t.task_type
      into v_parent_type
    from public.tasks as t
    where t.id = new.parent_id;

    if v_parent_type = 'epic' then
      raise exception 'An Epic cannot have Subtasks'
        using errcode = 'P0001';
    end if;
  end if;

  if new.parent_id is not null and new.epic_id is not null then
    if v_parent_changed and not v_epic_changed then
      -- Becoming a Subtask: Epic membership now comes from the Parent Task.
      new.epic_id := null;
    else
      raise exception 'A Subtask belongs to its Parent Task''s Epic'
        using errcode = 'P0001';
    end if;
  end if;

  if new.epic_id is null or not v_epic_changed then
    return new;
  end if;

  select *
    into v_epic
  from public.tasks as t
  where t.id = new.epic_id;

  if not found then
    raise exception 'Epic not found'
      using errcode = 'P0002';
  end if;

  if v_epic.task_type <> 'epic' then
    raise exception 'Target Task is not an Epic'
      using errcode = 'P0001';
  end if;

  if v_epic.project_id <> new.project_id then
    raise exception 'Epic and Task must be in the same Project'
      using errcode = 'P0001';
  end if;

  if v_epic.archived_at is not null then
    raise exception 'Archived Epics cannot receive Tasks'
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.assert_task_parent_legal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_parent public.tasks%rowtype;
begin
  if tg_op = 'UPDATE'
    and old.parent_id is not distinct from new.parent_id then
    return new;
  end if;

  if new.parent_id is null then
    if tg_op = 'UPDATE'
      and old.parent_id is not null
      and not public.is_trusted_system_call()
      and not public.can_create_tasks(new.project_id) then
      raise exception 'Only Manager+ can turn a Subtask into a root Task'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'A Task cannot be a Subtask of itself'
      using errcode = 'P0001';
  end if;

  select *
    into v_parent
  from public.tasks as t
  where t.id = new.parent_id;

  if not found then
    raise exception 'Parent Task not found'
      using errcode = 'P0002';
  end if;

  if v_parent.project_id <> new.project_id then
    raise exception 'Parent Task and Subtask must be in the same Project'
      using errcode = 'P0001';
  end if;

  if v_parent.parent_id is not null then
    raise exception 'A Subtask cannot have Subtasks'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.tasks as child
    where child.parent_id = new.id
      and child.id is distinct from new.id
  ) then
    raise exception 'A Parent Task cannot become a Subtask'
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.assign_tasks_to_sprint(p_updates jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  item jsonb;
  v_task_id uuid;
  v_sprint_id uuid;
  v_sprint_position integer;
  v_task_project uuid;
  v_set_sprint_id boolean;
begin
  if p_updates is null or jsonb_typeof(p_updates) <> 'array' then
    raise exception 'p_updates must be a JSON array'
      using errcode = 'P0001';
  end if;

  for item in select * from jsonb_array_elements(p_updates)
  loop
    v_task_id := (item ->> 'taskId')::uuid;
    v_set_sprint_id := item ? 'sprintId';
    v_sprint_id := nullif(item ->> 'sprintId', '')::uuid;
    v_sprint_position := nullif(item ->> 'sprintPosition', '')::integer;

    if v_task_id is null then
      raise exception 'Each update requires taskId'
        using errcode = 'P0001';
    end if;

    select t.project_id into v_task_project
    from public.tasks as t
    where t.id = v_task_id;

    if v_task_project is null then
      raise exception 'Task not found'
        using errcode = 'P0002';
    end if;

    if not public.can_edit_tasks(v_task_project) then
      raise exception 'Only Contributor+ can assign Tasks to Sprints'
        using errcode = '42501';
    end if;

    if v_set_sprint_id then
      update public.tasks as t
      set
        sprint_id = v_sprint_id,
        sprint_position = v_sprint_position
      where t.id = v_task_id;
    else
      update public.tasks as t
      set sprint_position = v_sprint_position
      where t.id = v_task_id;
    end if;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_sprint(p_sprint_id uuid)
 RETURNS public.sprints
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sprint_row public.sprints;
begin
  select * into sprint_row
  from public.sprints as s
  where s.id = p_sprint_id
  for update;

  if not found then
    raise exception 'Sprint not found'
      using errcode = 'P0002';
  end if;

  -- can_manage_board is NULL, not false, for a user outside the Team.
  if public.can_manage_board(sprint_row.project_id) is not true then
    raise exception 'Only Manager+ can cancel a Sprint'
      using errcode = '42501';
  end if;

  if sprint_row.state not in ('draft', 'active') then
    raise exception 'Only draft or active sprints can be canceled'
      using errcode = 'P0001';
  end if;

  update public.sprints as s
  set
    state = 'canceled',
    canceled_at = now()
  where s.id = p_sprint_id
  returning * into sprint_row;

  update public.tasks as t
  set
    sprint_id = null,
    sprint_position = null
  where t.sprint_id = p_sprint_id;

  insert into public.sprint_events (
    sprint_id,
    project_id,
    actor_id,
    event_type,
    payload
  ) values (
    p_sprint_id,
    sprint_row.project_id,
    (select auth.uid()),
    'canceled',
    '{}'::jsonb
  );

  return sprint_row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.clear_task_parent(p_task_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_child public.tasks%rowtype;
  v_parent public.tasks%rowtype;
begin
  select *
    into v_child
  from public.tasks as t
  where t.id = p_task_id;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if v_child.parent_id is null then
    return;
  end if;

  if not public.can_create_tasks(v_child.project_id) then
    raise exception 'Only Manager+ can turn a Subtask into a root Task'
      using errcode = '42501';
  end if;

  select *
    into v_parent
  from public.tasks as t
  where t.id = v_child.parent_id;

  update public.tasks as t
  set parent_id = null
  where t.id = v_child.id;

  insert into public.activity_log (
    task_id,
    project_id,
    user_id,
    action,
    metadata
  )
  values (
    v_child.id,
    v_child.project_id,
    (select auth.uid()),
    'updated',
    jsonb_build_object(
      'changes',
      jsonb_build_array(
        jsonb_build_object(
          'field', 'parent',
          'from', case
            when v_parent.id is null then null
            else jsonb_build_object('key', v_parent.task_key)
          end,
          'to', null
        )
      )
    )
  );

  if v_parent.id is not null then
    insert into public.activity_log (
      task_id,
      project_id,
      user_id,
      action,
      metadata
    )
    values (
      v_parent.id,
      v_parent.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'subtask',
            'from', jsonb_build_object('key', v_child.task_key),
            'to', null
          )
        )
      )
    );
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.close_sprint(p_sprint_id uuid, p_completed_task_ids uuid[], p_carryover_by_task_id jsonb DEFAULT '{}'::jsonb)
 RETURNS public.sprints
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sprint_row public.sprints;
  carry_row public.sprints;
  completed uuid[] := coalesce(p_completed_task_ids, '{}'::uuid[]);
  member_ids uuid[];
  incomplete uuid[];
  incomplete_id uuid;
  target_id uuid;
  carryover_map jsonb := coalesce(p_carryover_by_task_id, '{}'::jsonb);
  carryover_payload jsonb := '{}'::jsonb;
  next_pos_by_sprint jsonb := '{}'::jsonb;
  next_pos integer;
  distinct_target uuid;
begin
  if jsonb_typeof(carryover_map) <> 'object' then
    raise exception 'p_carryover_by_task_id must be a JSON object'
      using errcode = 'P0001';
  end if;

  select * into sprint_row
  from public.sprints as s
  where s.id = p_sprint_id
  for update;

  if not found then
    raise exception 'Sprint not found'
      using errcode = 'P0002';
  end if;

  -- can_manage_board is NULL, not false, for a user outside the Team.
  if public.can_manage_board(sprint_row.project_id) is not true then
    raise exception 'Only Manager+ can close a Sprint'
      using errcode = '42501';
  end if;

  if sprint_row.state <> 'active' then
    raise exception 'Only active sprints can be closed'
      using errcode = 'P0001';
  end if;

  select coalesce(array_agg(t.id), '{}'::uuid[])
  into member_ids
  from public.tasks as t
  where t.sprint_id = p_sprint_id
    and t.archived_at is null;

  -- Keep only completed ids that are still members.
  select coalesce(array_agg(x), '{}'::uuid[])
  into completed
  from unnest(completed) as x
  where x = any (member_ids);

  select coalesce(array_agg(m), '{}'::uuid[])
  into incomplete
  from unnest(member_ids) as m
  where not (m = any (completed));

  -- Validate all distinct non-null carryover targets used by incomplete tasks.
  for distinct_target in
    select distinct nullif(carryover_map ->> member_id::text, '')::uuid
    from unnest(incomplete) as member_id
    where carryover_map ? member_id::text
      and jsonb_typeof(carryover_map -> member_id::text) <> 'null'
      and nullif(carryover_map ->> member_id::text, '') is not null
  loop
    select * into carry_row
    from public.sprints as s
    where s.id = distinct_target
    for update;

    if not found then
      raise exception 'Carryover sprint not found'
        using errcode = 'P0002';
    end if;

    if carry_row.board_id is distinct from sprint_row.board_id then
      raise exception 'Carryover sprint must be on the same board'
        using errcode = '23514';
    end if;

    if carry_row.id = p_sprint_id then
      raise exception 'Carryover target cannot be the sprint being closed'
        using errcode = '23514';
    end if;

    if carry_row.state not in ('draft', 'active') then
      raise exception 'Carryover target must be a draft or active sprint'
        using errcode = '23514';
    end if;

    select coalesce(max(t.sprint_position), -1)
    into next_pos
    from public.tasks as t
    where t.sprint_id = distinct_target
      and t.archived_at is null;

    next_pos_by_sprint := next_pos_by_sprint || jsonb_build_object(
      distinct_target::text,
      next_pos
    );
  end loop;

  -- Close first so clearing incomplete membership does not emit Active
  -- scope events.
  update public.sprints as s
  set
    state = 'closed',
    completed_task_ids = completed,
    closed_at = now()
  where s.id = p_sprint_id
  returning * into sprint_row;

  -- Completed retain sprint_id (Closed Sprint membership — ADR 0021).

  for incomplete_id in
    select t.id
    from public.tasks as t
    where t.id = any (incomplete)
    order by t.sprint_position nulls last, t.created_at
  loop
    target_id := null;
    if
      carryover_map ? incomplete_id::text
      and jsonb_typeof(carryover_map -> incomplete_id::text) <> 'null'
    then
      target_id := nullif(carryover_map ->> incomplete_id::text, '')::uuid;
    end if;

    carryover_payload := carryover_payload || jsonb_build_object(
      incomplete_id::text,
      to_jsonb(target_id)
    );

    if target_id is null then
      update public.tasks as t
      set
        sprint_id = null,
        sprint_position = null
      where t.id = incomplete_id;
    else
      next_pos := coalesce(
        (next_pos_by_sprint ->> target_id::text)::integer,
        -1
      ) + 1;
      next_pos_by_sprint := next_pos_by_sprint || jsonb_build_object(
        target_id::text,
        next_pos
      );

      update public.tasks as t
      set
        sprint_id = target_id,
        sprint_position = next_pos
      where t.id = incomplete_id;
    end if;
  end loop;

  insert into public.sprint_events (
    sprint_id,
    project_id,
    actor_id,
    event_type,
    payload
  ) values (
    p_sprint_id,
    sprint_row.project_id,
    (select auth.uid()),
    'closed',
    jsonb_build_object(
      'committed_count', coalesce(cardinality(sprint_row.committed_task_ids), 0),
      'completed_count', coalesce(cardinality(completed), 0),
      'incomplete_count', coalesce(cardinality(incomplete), 0),
      'carryover_by_task_id', carryover_payload
    )
  );

  return sprint_row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_team_invite(p_invite_id uuid, p_user_id uuid)
 RETURNS public.team_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  invite public.team_invites;
  member public.team_members;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  select * into invite
  from public.team_invites as i
  where i.id = p_invite_id
  for update;

  if invite.id is null then
    raise exception 'Invite not found';
  end if;

  if invite.kind = 'open' then
    raise exception 'Open invites cannot be confirmed';
  end if;

  -- NULL, not false, for a user outside the Team.
  if public.can_manage_team_members(invite.team_id) is not true then
    raise exception 'Only Admin+ can confirm invites';
  end if;

  if invite.role = 'admin'::public.project_member_role
     and not public.is_team_owner(invite.team_id) then
    raise exception 'Only the Owner can confirm Admin invites';
  end if;

  if invite.status = 'revoked' then
    raise exception 'Invite has been revoked';
  end if;

  if invite.expires_at is not null and invite.expires_at < now() then
    update public.team_invites
    set status = 'expired'
    where id = invite.id;
    raise exception 'Invite has expired';
  end if;

  if invite.status <> 'pending' then
    raise exception 'Invite cannot be confirmed';
  end if;

  if p_user_id is null then
    raise exception 'User is required';
  end if;

  if invite.claimed_by is null then
    raise exception 'Invite has not been claimed';
  end if;

  if invite.claimed_by <> p_user_id then
    raise exception 'User has not claimed this invite';
  end if;

  if not exists (
    select 1 from public.profiles as pr where pr.id = p_user_id
  ) then
    raise exception 'User profile not found';
  end if;

  if exists (
    select 1
    from public.teams as t
    where t.id = invite.team_id
      and t.owner_id = p_user_id
  ) then
    raise exception 'Owner is already on this team';
  end if;

  if exists (
    select 1
    from public.team_members as m
    where m.team_id = invite.team_id
      and m.user_id = p_user_id
  ) then
    raise exception 'Already a member of this team';
  end if;

  insert into public.team_members (team_id, user_id, role)
  values (invite.team_id, p_user_id, invite.role)
  returning * into member;

  update public.team_invites
  set
    status = 'accepted',
    accepted_by = p_user_id
  where id = invite.id;

  return member;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_board_with_columns(p_project_id uuid, p_name text, p_base_branch text, p_is_development boolean DEFAULT true)
 RETURNS public.boards
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  next_position integer;
  board_row public.boards;
  board_name text;
  v_base_branch text;
  as_development boolean;
begin
  if not public.can_manage_board(p_project_id) then
    raise exception 'Only Manager+ can create Boards'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.projects as p where p.id = p_project_id
  ) then
    raise exception 'Project not found'
      using errcode = 'P0002';
  end if;

  board_name := nullif(btrim(coalesce(p_name, '')), '');
  if board_name is null then
    board_name := 'Board';
  end if;

  as_development := coalesce(p_is_development, false);
  v_base_branch := case
    when as_development then nullif(btrim(coalesce(p_base_branch, '')), '')
    else null
  end;

  select coalesce(max(b.position), -1) + 1 into next_position
  from public.boards as b
  where b.project_id = p_project_id;

  insert into public.boards (
    project_id,
    name,
    position,
    allowed_head_patterns,
    is_development
  )
  values (
    p_project_id,
    board_name,
    next_position,
    '{}',
    as_development
  )
  returning * into board_row;

  if v_base_branch is not null then
    update public.board_repositories as br
    set base_branch = v_base_branch
    where br.board_id = board_row.id;
  end if;

  insert into public.board_columns (id, board_id, project_id, name, position, is_done)
  values
    ('todo', board_row.id, p_project_id, 'To Do', 0, false),
    ('in_progress', board_row.id, p_project_id, 'In Progress', 1, false),
    ('in_review', board_row.id, p_project_id, 'In Review', 2, false),
    ('done', board_row.id, p_project_id, 'Done', 3, true);

  return board_row;
end;
$function$;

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

  v_task_type := coalesce(p_task_type, 'task'::public.task_type);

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

CREATE OR REPLACE FUNCTION public.create_task_link(p_source_task_id uuid, p_target_task_id uuid, p_kind text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_source public.tasks%rowtype;
  v_target public.tasks%rowtype;
  v_id uuid;
begin
  if p_kind is distinct from 'relates_to'
     and p_kind is distinct from 'blocks' then
    raise exception 'Unknown Task Link kind'
      using errcode = 'P0001';
  end if;

  if p_source_task_id = p_target_task_id then
    raise exception 'A Task cannot relate to itself'
      using errcode = 'P0001';
  end if;

  select * into v_source
  from public.tasks as t
  where t.id = p_source_task_id;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  select * into v_target
  from public.tasks as t
  where t.id = p_target_task_id;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(v_source.project_id) then
    raise exception 'Only Contributor+ can create a Task Link'
      using errcode = '42501';
  end if;

  if v_source.project_id <> v_target.project_id then
    raise exception 'Task Links must stay inside the same Project'
      using errcode = 'P0001';
  end if;

  if v_source.parent_id = v_target.id
     or v_target.parent_id = v_source.id then
    raise exception 'A Task Link cannot connect a Parent Task and its own Subtask'
      using errcode = 'P0001';
  end if;

  if p_kind = 'relates_to' and exists (
    select 1
    from public.task_links as existing
    where existing.kind = 'relates_to'
      and least(existing.source_task_id, existing.target_task_id)
        = least(p_source_task_id, p_target_task_id)
      and greatest(existing.source_task_id, existing.target_task_id)
        = greatest(p_source_task_id, p_target_task_id)
  ) then
    raise exception 'These Tasks are already linked'
      using errcode = 'P0001';
  end if;

  if p_kind = 'blocks' and exists (
    select 1
    from public.task_links as existing
    where existing.kind = 'blocks'
      and existing.source_task_id = p_source_task_id
      and existing.target_task_id = p_target_task_id
  ) then
    raise exception 'These Tasks are already linked'
      using errcode = 'P0001';
  end if;

  if p_kind = 'blocks'
     and public.blocks_link_would_cycle(p_source_task_id, p_target_task_id) then
    raise exception 'A cyclic blocks chain is not allowed'
      using errcode = 'P0001';
  end if;

  insert into public.task_links (
    created_by,
    kind,
    project_id,
    source_task_id,
    target_task_id
  )
  values (
    (select auth.uid()),
    p_kind,
    v_source.project_id,
    p_source_task_id,
    p_target_task_id
  )
  returning id into v_id;

  insert into public.activity_log (
    task_id,
    project_id,
    user_id,
    action,
    metadata
  )
  values
    (
      v_source.id,
      v_source.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'task_link',
            'from', null,
            'to', jsonb_build_object('key', v_target.task_key, 'kind', p_kind)
          )
        )
      )
    ),
    (
      v_target.id,
      v_target.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'task_link',
            'from', null,
            'to', jsonb_build_object('key', v_source.task_key, 'kind', p_kind)
          )
        )
      )
    );

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_board_column(p_board_id uuid, p_column_id text, p_move_tasks_to text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  board_project uuid;
  column_exists boolean;
  target_column text;
  remaining_count integer;
  moved_count integer := 0;
begin
  select b.project_id into board_project
  from public.boards as b
  where b.id = p_board_id;

  if board_project is null then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if not public.can_manage_board(board_project) then
    raise exception 'Only Manager+ can delete columns'
      using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id = p_column_id
  ) into column_exists;

  if not column_exists then
    raise exception 'Column not found'
      using errcode = 'P0002';
  end if;

  select count(*)::integer into remaining_count
  from public.board_columns as bc
  where bc.board_id = p_board_id;

  if remaining_count <= 1 then
    raise exception 'Cannot delete the last column'
      using errcode = 'P0001';
  end if;

  if p_move_tasks_to is not null then
    if p_move_tasks_to = p_column_id then
      raise exception 'Cannot move tasks onto the column being deleted'
        using errcode = 'P0001';
    end if;

    select bc.id into target_column
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id = p_move_tasks_to;

    if target_column is null then
      raise exception 'Target column not found'
        using errcode = 'P0002';
    end if;
  else
    select bc.id into target_column
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id <> p_column_id
    order by bc.position, bc.id
    limit 1;
  end if;

  -- Every Task on the column, whatever the caller can see: hidden by filters,
  -- outside the Sprint scope, or archived.
  update public.tasks as t
  set status = target_column
  where t.board_id = p_board_id
    and t.status = p_column_id;

  get diagnostics moved_count = row_count;

  delete from public.board_columns as bc
  where bc.board_id = p_board_id
    and bc.id = p_column_id;

  return moved_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_task_link(p_link_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_link public.task_links%rowtype;
  v_source public.tasks%rowtype;
  v_target public.tasks%rowtype;
begin
  select * into v_link
  from public.task_links as link
  where link.id = p_link_id;

  if not found then
    raise exception 'Task Link not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(v_link.project_id) then
    raise exception 'Only Contributor+ can remove a Task Link'
      using errcode = '42501';
  end if;

  select * into v_source
  from public.tasks as t
  where t.id = v_link.source_task_id;

  select * into v_target
  from public.tasks as t
  where t.id = v_link.target_task_id;

  delete from public.task_links as link
  where link.id = p_link_id;

  if v_source.id is not null then
    insert into public.activity_log (
      task_id,
      project_id,
      user_id,
      action,
      metadata
    )
    values (
      v_source.id,
      v_link.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'task_link',
            'from', case
              when v_target.id is null then null
              else jsonb_build_object('key', v_target.task_key, 'kind', v_link.kind)
            end,
            'to', null
          )
        )
      )
    );
  end if;

  if v_target.id is not null then
    insert into public.activity_log (
      task_id,
      project_id,
      user_id,
      action,
      metadata
    )
    values (
      v_target.id,
      v_link.project_id,
      (select auth.uid()),
      'updated',
      jsonb_build_object(
        'changes',
        jsonb_build_array(
          jsonb_build_object(
            'field', 'task_link',
            'from', case
              when v_source.id is null then null
              else jsonb_build_object('key', v_source.task_key, 'kind', v_link.kind)
            end,
            'to', null
          )
        )
      )
    );
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_task_estimate_manager()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
begin
  -- A new Task without an Estimate, or an update that keeps it, is anyone's.
  if tg_op = 'INSERT' then
    if new.estimate is null then
      return new;
    end if;
  elsif new.estimate is not distinct from old.estimate then
    return new;
  end if;

  if not public.is_trusted_system_call()
     and not public.can_manage_board(new.project_id) then
    raise exception 'Only Manager+ can edit an Estimate'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

-- A Contributor inserts Subtasks (create_task with parent_id, or straight
-- into tasks under tasks_insert_subtasks): the Estimate guard covers inserts.
drop trigger if exists tasks_estimate_manager_guard on public.tasks;
create trigger tasks_estimate_manager_guard
  before insert or update of estimate on public.tasks
  for each row
  execute function public.enforce_task_estimate_manager();

CREATE OR REPLACE FUNCTION public.guard_team_owner_id()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
begin
  if new.owner_id is distinct from old.owner_id
     and old.owner_id is distinct from (select auth.uid()) then
    raise exception 'Only the Owner can transfer ownership';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.move_project_label(p_label_id uuid, p_target_project_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  source_project uuid;
  label_name text;
begin
  select l.project_id, l.name into source_project, label_name
  from public.labels as l
  where l.id = p_label_id;

  if source_project is null or not public.can_view_project(source_project) then
    raise exception 'Label not found'
      using errcode = 'P0002';
  end if;

  if source_project = p_target_project_id then
    return;
  end if;

  if not public.is_project_owner(source_project) then
    raise exception 'Only the Owner can move Labels'
      using errcode = '42501';
  end if;

  if not public.is_project_owner(p_target_project_id) then
    raise exception 'Only the Owner of the target Project''s Team can move Labels into it'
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
$function$;

CREATE OR REPLACE FUNCTION public.persist_task_moves(p_board_id uuid, p_updates jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  board_project uuid;
  item jsonb;
  v_task_id uuid;
  v_position integer;
  v_status text;
  v_keep_status boolean;
  v_task_board uuid;
  v_old_status text;
begin
  if p_updates is null or jsonb_typeof(p_updates) <> 'array' then
    raise exception 'p_updates must be a JSON array'
      using errcode = 'P0001';
  end if;

  select b.project_id into board_project
  from public.boards as b
  where b.id = p_board_id;

  if board_project is null then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(board_project) then
    raise exception 'Only Contributor+ can move Tasks'
      using errcode = '42501';
  end if;

  for item in select * from jsonb_array_elements(p_updates)
  loop
    v_task_id := (item ->> 'id')::uuid;
    v_position := (item ->> 'position')::integer;
    v_status := item ->> 'status';
    v_keep_status := coalesce((item ->> 'keep_status')::boolean, false);

    if v_task_id is null or v_position is null or v_status is null then
      raise exception 'Each update requires id, position, and status'
        using errcode = 'P0001';
    end if;

    select t.board_id, t.status
      into v_task_board, v_old_status
    from public.tasks as t
    where t.id = v_task_id;

    if v_task_board is null then
      raise exception 'Task not found'
        using errcode = 'P0002';
    end if;

    if v_task_board <> p_board_id then
      raise exception 'Task does not belong to board'
        using errcode = 'P0001';
    end if;

    if v_keep_status then
      -- Only renumbered: a status changed meanwhile stays, and so does the
      -- position (it belongs to the column the Task left).
      update public.tasks as t
      set position = v_position
      where t.id = v_task_id
        and t.board_id = p_board_id
        and t.status = v_status;

      continue;
    end if;

    if v_old_status is distinct from v_status
       and exists (
         select 1
         from public.board_columns as bc
         where bc.board_id = p_board_id
           and bc.id = v_status
           and bc.is_done
       )
    then
      perform public.assert_task_may_enter_done(v_task_id);
    end if;

    update public.tasks as t
    set
      position = v_position,
      status = v_status
    where t.id = v_task_id
      and t.board_id = p_board_id;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reorder_board_columns(p_board_id uuid, p_column_ids text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  board_project uuid;
  expected_count integer;
  matched_count integer;
  id_count integer;
begin
  select b.project_id into board_project
  from public.boards as b
  where b.id = p_board_id;

  if board_project is null then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if not public.can_manage_board(board_project) then
    raise exception 'Only Manager+ can reorder columns'
      using errcode = '42501';
  end if;

  select count(*)::integer into expected_count
  from public.board_columns as bc
  where bc.board_id = p_board_id;

  id_count := coalesce(cardinality(p_column_ids), 0);

  if id_count = 0 or id_count <> expected_count then
    raise exception 'Column id list must include every column on the board'
      using errcode = 'P0001';
  end if;

  select count(*)::integer into matched_count
  from unnest(p_column_ids) as col_id(id)
  inner join public.board_columns as bc
    on bc.board_id = p_board_id
    and bc.id = col_id.id;

  if matched_count <> expected_count then
    raise exception 'Column id list contains unknown columns'
      using errcode = 'P0001';
  end if;

  if (
    select count(*)::integer
    from (
      select distinct unnest(p_column_ids) as id
    ) as distinct_ids
  ) <> id_count then
    raise exception 'Column id list contains duplicates'
      using errcode = 'P0001';
  end if;

  update public.board_columns as bc
  set position = (u.ordinality - 1)::integer
  from unnest(p_column_ids) with ordinality as u(id, ordinality)
  where bc.board_id = p_board_id
    and bc.id = u.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.replace_task_labels(p_task_id uuid, p_label_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  task_project uuid;
  label_ids uuid[] := coalesce(p_label_ids, '{}'::uuid[]);
  distinct_count integer;
  matched_count integer;
  v_label_names_before text[];
  v_label_names_after text[];
begin
  select t.project_id into task_project
  from public.tasks as t
  where t.id = p_task_id;

  if task_project is null then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(task_project) then
    raise exception 'Only Contributor+ can change a Task''s Labels'
      using errcode = '42501';
  end if;

  select count(*)::integer into distinct_count
  from (
    select distinct unnest(label_ids) as id
  ) as distinct_ids;

  if distinct_count <> coalesce(cardinality(label_ids), 0) then
    raise exception 'Label id list contains duplicates'
      using errcode = 'P0001';
  end if;

  select count(*)::integer into matched_count
  from unnest(label_ids) as lid(id)
  inner join public.labels as l
    on l.id = lid.id
    and l.project_id = task_project;

  if matched_count <> distinct_count then
    raise exception 'Label id list contains unknown labels'
      using errcode = 'P0001';
  end if;

  v_label_names_before := public.task_label_names(p_task_id);

  delete from public.task_labels
  where task_id = p_task_id;

  insert into public.task_labels (task_id, label_id)
  select p_task_id, lid.id
  from unnest(label_ids) as lid(id);

  v_label_names_after := public.task_label_names(p_task_id);
  if v_label_names_after is distinct from v_label_names_before then
    perform public.record_task_activity(
      p_task_id,
      jsonb_build_array(jsonb_build_object(
        'field', 'labels',
        'from', to_jsonb(v_label_names_before),
        'to', to_jsonb(v_label_names_after)
      ))
    );
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_board_done_column(p_board_id uuid, p_column_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  project_uuid uuid;
begin
  select b.project_id into project_uuid
  from public.boards as b
  where b.id = p_board_id;

  if project_uuid is null then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if not public.can_manage_board(project_uuid) then
    raise exception 'Only Manager+ can set the Done column'
      using errcode = '42501';
  end if;

  if p_column_id is not null and not exists (
    select 1
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id = p_column_id
  ) then
    raise exception 'Column not found'
      using errcode = 'P0002';
  end if;

  update public.board_columns as bc
  set is_done = false
  where bc.board_id = p_board_id
    and bc.is_done;

  if p_column_id is not null then
    update public.board_columns as bc
    set is_done = true
    where bc.board_id = p_board_id
      and bc.id = p_column_id;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_task_parent(p_child_id uuid, p_parent_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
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
    raise exception 'Only Contributor+ can link a Subtask'
      using errcode = '42501';
  end if;

  v_status := public.parent_board_column(v_child.board_id, v_child.status, v_parent.board_id);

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
$function$;

CREATE OR REPLACE FUNCTION public.start_sprint(p_sprint_id uuid, p_starts_on date, p_ends_on date)
 RETURNS public.sprints
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sprint_row public.sprints;
  committed uuid[];
begin
  select * into sprint_row
  from public.sprints as s
  where s.id = p_sprint_id
  for update;

  if not found then
    raise exception 'Sprint not found'
      using errcode = 'P0002';
  end if;

  -- can_manage_board is NULL, not false, for a user outside the Team.
  if public.can_manage_board(sprint_row.project_id) is not true then
    raise exception 'Only Manager+ can start a Sprint'
      using errcode = '42501';
  end if;

  if sprint_row.state <> 'draft' then
    raise exception 'Only draft sprints can be started'
      using errcode = 'P0001';
  end if;

  if p_starts_on is null or p_ends_on is null or p_starts_on > p_ends_on then
    raise exception 'Active sprint requires valid start and end dates'
      using errcode = '23514';
  end if;

  select coalesce(array_agg(t.id order by t.sprint_position nulls last, t.created_at), '{}'::uuid[])
  into committed
  from public.tasks as t
  where t.sprint_id = p_sprint_id
    and t.archived_at is null;

  update public.sprints as s
  set
    state = 'active',
    starts_on = p_starts_on,
    ends_on = p_ends_on,
    committed_task_ids = committed,
    started_at = now(),
    completed_task_ids = '{}'::uuid[],
    closed_at = null,
    canceled_at = null
  where s.id = p_sprint_id
  returning * into sprint_row;

  insert into public.sprint_events (
    sprint_id,
    project_id,
    actor_id,
    event_type,
    payload
  ) values (
    p_sprint_id,
    sprint_row.project_id,
    (select auth.uid()),
    'started',
    jsonb_build_object(
      'committed_count', coalesce(cardinality(committed), 0),
      'starts_on', p_starts_on,
      'ends_on', p_ends_on
    )
  );

  return sprint_row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tasks_archive_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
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
    if not public.is_trusted_system_call()
       and not public.can_delete_tasks(old.project_id) then
      raise exception 'Only Manager+ can archive Tasks'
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
    if not public.is_trusted_system_call()
       and not public.can_delete_tasks(old.project_id) then
      raise exception 'Only Manager+ can restore Tasks'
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

    if board_maintenance
       and not public.is_trusted_system_call()
       and not public.can_manage_board(old.project_id) then
      raise exception 'Task is archived and cannot be modified'
        using errcode = 'P0001';
    end if;

    return new;
  end if;

  new.archived_by := null;
  new.archived_at := null;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tasks_sprint_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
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
     and not public.is_trusted_system_call()
     and not public.can_manage_board(coalesce(new.project_id, old.project_id)) then
    raise exception 'Only Manager+ can change Sprint membership'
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
$function$;

CREATE OR REPLACE FUNCTION public.tasks_sprint_insert_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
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
     and not public.is_trusted_system_call()
     and not public.can_manage_board(new.project_id) then
    raise exception 'Only Manager+ can change Sprint membership'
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
$function$;

CREATE OR REPLACE FUNCTION public.transfer_team_ownership(p_team_id uuid, p_new_owner_id uuid)
 RETURNS public.teams
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  team public.teams;
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  select * into team
  from public.teams as t
  where t.id = p_team_id
  for update;

  if team.id is null then
    raise exception 'Team not found';
  end if;

  if team.owner_id is distinct from caller then
    raise exception 'Only the Owner can transfer ownership';
  end if;

  if p_new_owner_id is null then
    raise exception 'New owner is required';
  end if;

  if p_new_owner_id = caller then
    raise exception 'Already the owner';
  end if;

  if not exists (
    select 1
    from public.team_members as m
    where m.team_id = p_team_id
      and m.user_id = p_new_owner_id
  ) then
    raise exception 'New owner must be a current team member';
  end if;

  if not exists (
    select 1 from public.profiles as pr where pr.id = p_new_owner_id
  ) then
    raise exception 'User profile not found';
  end if;

  -- While teams.owner_id is still the caller: exempt from the joined-Team cap.
  insert into public.team_members (team_id, user_id, role)
  values (p_team_id, caller, 'admin'::public.project_member_role)
  on conflict (team_id, user_id) do update
    set role = excluded.role;

  update public.teams
  set owner_id = p_new_owner_id
  where id = p_team_id
  returning * into team;

  -- After the move: the Watch cleanup trigger sees the new Owner and skips.
  delete from public.team_members
  where team_id = p_team_id
    and user_id = p_new_owner_id;

  return team;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_task_details(p_task_id uuid, p_patch jsonb DEFAULT '{}'::jsonb, p_label_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  task_project uuid;
  patch jsonb := coalesce(p_patch, '{}'::jsonb);
  label_ids uuid[];
  distinct_count integer;
  matched_count integer;
  v_link_id uuid;
  v_repository_id uuid;
  v_repo_count integer;
  v_link_count integer;
  v_link public.task_git_links;
  v_found boolean := false;
  v_branch text;
  v_pr_number integer;
  v_pr_state text;
  v_pr_url text;
  v_changes jsonb := '[]'::jsonb;
  v_label_names_before text[];
  v_label_names_after text[];
begin
  select t.project_id into task_project
  from public.tasks as t
  where t.id = p_task_id;

  if task_project is null then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(task_project) then
    raise exception 'Only Contributor+ can update Tasks'
      using errcode = '42501';
  end if;

  if patch ? 'estimate' and not public.can_manage_board(task_project) then
    raise exception 'Only Manager+ can edit an Estimate'
      using errcode = '42501';
  end if;

  update public.tasks as t
  set
    title = case
      when patch ? 'title' then nullif(btrim(patch ->> 'title'), '')
      else t.title
    end,
    description = case
      when patch ? 'description' then patch ->> 'description'
      else t.description
    end,
    priority = case
      when patch ? 'priority' then patch ->> 'priority'
      else t.priority
    end,
    deadline = case
      when patch ? 'deadline' then nullif(patch ->> 'deadline', '')::timestamptz
      else t.deadline
    end,
    linked_commit_sha = case
      when patch ? 'linked_commit_sha' then nullif(btrim(patch ->> 'linked_commit_sha'), '')
      else t.linked_commit_sha
    end,
    task_type = case
      when patch ? 'task_type' then (patch ->> 'task_type')::public.task_type
      else t.task_type
    end,
    epic_id = case
      when patch ? 'epic_id' then nullif(patch ->> 'epic_id', '')::uuid
      else t.epic_id
    end,
    epic_color = case
      when patch ? 'epic_color' then nullif(patch ->> 'epic_color', '')
      else t.epic_color
    end,
    assignee_id = case
      when patch ? 'assignee_id' then nullif(patch ->> 'assignee_id', '')::uuid
      else t.assignee_id
    end,
    author_id = case
      when patch ? 'author_id' then nullif(patch ->> 'author_id', '')::uuid
      else t.author_id
    end,
    status = case
      when patch ? 'status' then patch ->> 'status'
      else t.status
    end,
    position = case
      when patch ? 'position' then (patch ->> 'position')::integer
      else t.position
    end,
    board_id = case
      when patch ? 'board_id' then (patch ->> 'board_id')::uuid
      else t.board_id
    end,
    estimate = case
      when patch ? 'estimate' then
        case
          when patch ->> 'estimate' is null or patch ->> 'estimate' = '' then null
          else (patch ->> 'estimate')::integer
        end
      else t.estimate
    end
  where t.id = p_task_id;

  if patch ?| array['branch_name', 'pr_number', 'pr_state', 'pr_url'] then
    v_link_id := nullif(patch ->> 'git_link_id', '')::uuid;
    v_repository_id := nullif(patch ->> 'repository_id', '')::uuid;

    if v_link_id is not null then
      select * into v_link
      from public.task_git_links as l
      where l.id = v_link_id
        and l.task_id = p_task_id;
      v_found := found;

      if v_found then
        if v_repository_id is not null and v_repository_id <> v_link.repository_id then
          raise exception 'Git link belongs to another Repository'
            using errcode = '22023';
        end if;
        v_repository_id := v_link.repository_id;
      end if;
    end if;

    if v_repository_id is null then
      select count(*)::integer, (array_agg(r.id))[1]
      into v_repo_count, v_repository_id
      from public.project_repositories as r
      where r.project_id = task_project;

      if v_repo_count <> 1 then
        raise exception 'repository_id is required when the Project has % Repositories', v_repo_count
          using errcode = '22023';
      end if;
    end if;

    -- No id: the single Git link of this Repository, as before ADR 0036.
    if v_link_id is null then
      select count(*)::integer into v_link_count
      from public.task_git_links as l
      where l.task_id = p_task_id
        and l.repository_id = v_repository_id;

      if v_link_count > 1 then
        raise exception 'git_link_id is required when the Task has % Git links in this Repository', v_link_count
          using errcode = '22023';
      end if;

      select * into v_link
      from public.task_git_links as l
      where l.task_id = p_task_id
        and l.repository_id = v_repository_id;
      v_found := found;
    end if;

    v_branch := case when patch ? 'branch_name'
      then nullif(btrim(patch ->> 'branch_name'), '') else v_link.branch_name end;
    v_pr_number := case when patch ? 'pr_number'
      then nullif(patch ->> 'pr_number', '')::integer else v_link.pr_number end;
    v_pr_state := case when patch ? 'pr_state'
      then nullif(patch ->> 'pr_state', '') else v_link.pr_state end;
    v_pr_url := case when patch ? 'pr_url'
      then nullif(patch ->> 'pr_url', '') else v_link.pr_url end;

    -- Activity: branch / PR of this Git link, before → after.
    if v_found and v_link.branch_name is distinct from v_branch
       or not v_found and v_branch is not null then
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'field', 'branch',
        'from', case when v_found then v_link.branch_name end,
        'to', v_branch
      ));
    end if;

    if (case when v_found then v_link.pr_number end) is distinct from v_pr_number
       or (case when v_found and v_link.pr_number is not null then v_link.pr_state end)
          is distinct from (case when v_pr_number is not null then v_pr_state end) then
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'field', 'pr',
        'from', case
          when v_found and v_link.pr_number is not null then jsonb_build_object(
            'number', v_link.pr_number, 'state', v_link.pr_state
          )
        end,
        'to', case
          when v_pr_number is not null then jsonb_build_object(
            'number', v_pr_number, 'state', v_pr_state
          )
        end
      ));
    end if;

    if v_branch is null and v_pr_number is null then
      if v_found then
        delete from public.task_git_links as l
        where l.id = v_link.id;
      end if;
    elsif v_found then
      update public.task_git_links as l
      set
        branch_name = v_branch,
        pr_number = v_pr_number,
        pr_state = v_pr_state,
        pr_url = v_pr_url
      where l.id = v_link.id;
    else
      insert into public.task_git_links (
        id, task_id, repository_id, project_id, branch_name, pr_number, pr_state, pr_url
      )
      values (
        coalesce(v_link_id, gen_random_uuid()),
        p_task_id, v_repository_id, task_project, v_branch, v_pr_number, v_pr_state, v_pr_url
      );
    end if;
  end if;

  if p_label_ids is null then
    perform public.record_task_activity(p_task_id, v_changes);
    return;
  end if;

  label_ids := coalesce(p_label_ids, '{}'::uuid[]);

  select count(*)::integer into distinct_count
  from (
    select distinct unnest(label_ids) as id
  ) as distinct_ids;

  if distinct_count <> coalesce(cardinality(label_ids), 0) then
    raise exception 'Label id list contains duplicates'
      using errcode = 'P0001';
  end if;

  select count(*)::integer into matched_count
  from unnest(label_ids) as lid(id)
  inner join public.labels as l
    on l.id = lid.id
    and l.project_id = task_project;

  if matched_count <> distinct_count then
    raise exception 'Label id list contains unknown labels'
      using errcode = 'P0001';
  end if;

  v_label_names_before := public.task_label_names(p_task_id);

  delete from public.task_labels
  where task_id = p_task_id;

  insert into public.task_labels (task_id, label_id)
  select p_task_id, lid.id
  from unnest(label_ids) as lid(id);

  v_label_names_after := public.task_label_names(p_task_id);
  if v_label_names_after is distinct from v_label_names_before then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'labels',
      'from', to_jsonb(v_label_names_before),
      'to', to_jsonb(v_label_names_after)
    ));
  end if;

  perform public.record_task_activity(p_task_id, v_changes);
end;
$function$;
