-- TASK-182: the Role helpers answer false, not NULL, for a user outside the
-- Team; calls without a user pass the guard triggers on `tasks` explicitly.
--
-- has_team_role and can_manage_team_members computed
--   is_team_owner(team) or team_member_role_of(team) = <role(s)>
-- and team_member_role_of is NULL for a user outside the Team, so the answer
-- was `false or NULL` = NULL. Every helper built on them inherited it
-- (has_project_role, can_create_tasks, can_edit_tasks, can_delete_tasks,
-- can_manage_board, can_create_project, can_manage_members,
-- can_manage_project_settings, can_manage_task_watcher). In plpgsql
-- `if not NULL` does not raise, so `if not helper(...) then raise` let such a
-- user through; BUG-181 and #490 closed the known holes one by one with
-- `is not true`. Both roots now coalesce to false.

create or replace function public.has_team_role(
  team_uuid uuid,
  allowed public.project_member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.is_team_owner(team_uuid)
      or public.team_member_role_of(team_uuid) = any (allowed),
    false
  );
$$;

create or replace function public.can_manage_team_members(team_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.is_team_owner(team_uuid)
      or public.team_member_role_of(team_uuid) = 'admin'::public.project_member_role,
    false
  );
$$;

-- The security invoker guard triggers on `tasks` let calls without a user
-- through only because the helpers answered NULL for them. Those calls are
-- real: the GitHub webhook and merge sync write Tasks with the service_role
-- key, and data fixes in migrations, cron and SQL sessions run as postgres
-- with no JWT. They now pass explicitly.
--
-- A trusted system call has no user (auth.uid() is NULL) and either the
-- service_role JWT, or no JWT at all under postgres, service_role or
-- supabase_admin (the platform's superuser). A security definer function runs
-- as postgres; reached with the anon JWT (or an authenticated JWT without a
-- user) it is not a system call.
--
-- Security invoker on purpose: current_user must be the caller's, not the
-- owner's.
create or replace function public.is_trusted_system_call()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select auth.uid()) is null
    and (
      (select auth.role()) is not distinct from 'service_role'
      or (
        (select auth.role()) is null
        and current_user in ('postgres', 'service_role', 'supabase_admin')
      )
    );
$$;

comment on function public.is_trusted_system_call() is
  'True for a call without a user under a trusted role (service_role JWT, or postgres / service_role / supabase_admin without a JWT). Guard triggers on tasks let it past the Role checks.';

-- The guard triggers call it with the caller's privileges.
revoke all on function public.is_trusted_system_call() from public, anon;
grant execute on function public.is_trusted_system_call() to authenticated, service_role;

-- The guard triggers' bodies are those of 20261130130000 (tasks_archive_guard),
-- 20261202140000 (tasks_sprint_guard, tasks_sprint_insert_guard),
-- 20260921130100 (assert_task_epic_rules), 20260813112605
-- (assert_task_parent_legal) and 20260807093114
-- (enforce_task_estimate_manager); each Role check now reads
--   not public.is_trusted_system_call() and not <helper>(...)

create or replace function public.assert_task_epic_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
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
    raise exception 'Only managers can create or convert Epics'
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
$$;

create or replace function public.assert_task_parent_legal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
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
      raise exception 'Only managers can turn a Subtask into a root Task'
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
$$;

create or replace function public.enforce_task_estimate_manager()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.estimate is not distinct from old.estimate then
    return new;
  end if;

  if not public.is_trusted_system_call()
     and not public.can_manage_board(new.project_id) then
    raise exception 'Only managers can edit task estimate'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.tasks_archive_guard()
returns trigger
language plpgsql
security invoker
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
    if not public.is_trusted_system_call()
       and not public.can_delete_tasks(old.project_id) then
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
    if not public.is_trusted_system_call()
       and not public.can_delete_tasks(old.project_id) then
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
$$;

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
     and not public.is_trusted_system_call()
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
     and not public.is_trusted_system_call()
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
