-- TASK-227: guards that read other rows and then allow a write lock first.
--
-- These triggers read, decide and let the write through. Without a lock two
-- transactions both read the state before the other's write, and both passed:
--   * parent: Task A under B while B goes under A, or a new Subtask under a
--     Task that is becoming a Subtask itself;
--   * `blocks` links: A blocks B while B blocks A;
--   * the last two Boards of a Project deleted at once;
--   * the caps on owned and joined Teams (ADR 0032).
--
-- Now each takes a row lock on the row that owns the rule and reads after it:
-- the Project for Tasks, links and Boards, the user's profile for the caps, as
-- `assert_team_projects_cap` does with the Team (20261214130000). In READ
-- COMMITTED each statement of a trigger function takes a new snapshot, so the
-- check must stay in a statement after the lock.
--
-- `for no key update` does not wait on the key-share locks that inserts of rows
-- referencing the Project or the profile take: creating a root Task, moving or
-- editing Tasks goes on. It waits on an edit of the Project or profile itself.
-- A write that leaves the checked columns alone takes no lock.
--
-- Order: the Task or Board row first, then the Project. An UPDATE or DELETE has
-- its own row locked before the trigger runs. An INSERT has not, and its foreign
-- keys lock the Board only after the trigger, so the Parent guard locks the Board
-- itself first; otherwise a new Subtask and a delete of its Board deadlock.
-- Do not take the Project lock and then update Tasks in the same transaction: a
-- Parent change on one of them would deadlock.

-- ---------------------------------------------------------------------------
-- The Project lock
-- ---------------------------------------------------------------------------

-- Security definer: a row lock needs the UPDATE policy of `projects`, which a
-- Contributor linking Tasks does not pass (as `lock_sprint_for_task_membership`).
-- It returns nothing; the guards read under the caller's RLS, as before.
create or replace function public.lock_project_for_guard(p_project_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.projects as p
  where p.id = p_project_id
  for no key update;
end;
$$;

revoke all on function public.lock_project_for_guard(uuid) from public, anon;
grant execute on function public.lock_project_for_guard(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The Board lock of a Task
-- ---------------------------------------------------------------------------

-- The lock the foreign key takes anyway, only earlier. `for key share` waits on
-- a delete of the Board and on nothing else: not on an edit of the Board, nor on
-- `delete_board_column`, which goes on to move Tasks. Security definer as above.
create or replace function public.lock_board_for_task(p_board_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.boards as b
  where b.id = p_board_id
  for key share;
end;
$$;

revoke all on function public.lock_board_for_task(uuid) from public, anon;
grant execute on function public.lock_board_for_task(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Parent Task: one level, no cycle (body of 20261210120000)
-- ---------------------------------------------------------------------------

create or replace function public.assert_task_parent_legal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parent_project_id uuid;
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

  select t.project_id
    into v_parent_project_id
  from public.tasks as t
  where t.id = new.parent_id;

  if not found then
    raise exception 'Parent Task not found'
      using errcode = 'P0002';
  end if;

  if v_parent_project_id <> new.project_id then
    raise exception 'Parent Task and Subtask must be in the same Project'
      using errcode = 'P0001';
  end if;

  -- Both checks below read other Tasks: wait for a Parent change in progress
  -- in this Project, then read what it left. The Board goes first (Order above).
  perform public.lock_board_for_task(new.board_id);
  perform public.lock_project_for_guard(v_parent_project_id);

  if exists (
    select 1
    from public.tasks as t
    where t.id = new.parent_id
      and t.parent_id is not null
  ) then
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

-- ---------------------------------------------------------------------------
-- Task Links: no `blocks` cycle (body of 20260814094923)
-- ---------------------------------------------------------------------------

create or replace function public.assert_task_link_legal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.tasks%rowtype;
  v_target public.tasks%rowtype;
begin
  if new.source_task_id = new.target_task_id then
    raise exception 'A Task cannot relate to itself'
      using errcode = 'P0001';
  end if;

  if new.kind is distinct from 'relates_to'
     and new.kind is distinct from 'blocks' then
    raise exception 'Unknown Task Link kind'
      using errcode = 'P0001';
  end if;

  select * into v_source
  from public.tasks as t
  where t.id = new.source_task_id;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  select * into v_target
  from public.tasks as t
  where t.id = new.target_task_id;

  if not found then
    raise exception 'Task not found'
      using errcode = 'P0002';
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

  -- The checks for `blocks` below read other links: wait for a link being added
  -- in this Project, then read what it left. An update that keeps the ends and
  -- the kind (created_by cleared with a deleted account) adds no link.
  if new.kind = 'blocks'
     and (
       tg_op = 'INSERT'
       or (new.kind, new.source_task_id, new.target_task_id)
         is distinct from (old.kind, old.source_task_id, old.target_task_id)
     ) then
    perform public.lock_project_for_guard(v_source.project_id);
  end if;

  if new.kind = 'relates_to' and exists (
    select 1
    from public.task_links as existing
    where existing.kind = 'relates_to'
      and existing.id is distinct from new.id
      and least(existing.source_task_id, existing.target_task_id)
        = least(new.source_task_id, new.target_task_id)
      and greatest(existing.source_task_id, existing.target_task_id)
        = greatest(new.source_task_id, new.target_task_id)
  ) then
    raise exception 'These Tasks are already linked'
      using errcode = 'P0001';
  end if;

  if new.kind = 'blocks' and exists (
    select 1
    from public.task_links as existing
    where existing.kind = 'blocks'
      and existing.id is distinct from new.id
      and existing.source_task_id = new.source_task_id
      and existing.target_task_id = new.target_task_id
  ) then
    raise exception 'These Tasks are already linked'
      using errcode = 'P0001';
  end if;

  if new.kind = 'blocks'
     and public.blocks_link_would_cycle(new.source_task_id, new.target_task_id) then
    raise exception 'A cyclic blocks chain is not allowed'
      using errcode = 'P0001';
  end if;

  new.project_id := v_source.project_id;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Last Board of a Project (body of 20260810132104)
-- ---------------------------------------------------------------------------

create or replace function public.guard_last_board()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- CASCADE from projects DELETE: parent row is already gone.
  if not exists (
    select 1 from public.projects as p where p.id = old.project_id
  ) then
    return old;
  end if;

  -- Wait for another Board being deleted in this Project, then count.
  perform public.lock_project_for_guard(old.project_id);

  if (
    select count(*)::integer
    from public.boards as b
    where b.project_id = old.project_id
  ) <= 1 then
    raise exception 'Cannot delete the last board in a project';
  end if;

  if exists (
    select 1 from public.tasks as t where t.board_id = old.id
  ) then
    raise exception 'Cannot delete a board that still has tasks';
  end if;

  return old;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team caps (bodies of 20260925120000)
-- ---------------------------------------------------------------------------

create or replace function public.assert_teams_owned_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap integer := public.teams_owned_cap();
  v_count integer;
begin
  if tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then
    return new;
  end if;

  perform 1 from public.profiles as pr where pr.id = new.owner_id for no key update;

  select count(*)::integer
  into v_count
  from public.teams as t
  where t.owner_id = new.owner_id
    and (tg_op = 'INSERT' or t.id <> new.id);

  if v_count >= v_cap then
    raise exception 'A user may own at most % Teams', v_cap
      using errcode = 'P0001', hint = 'teams_owned_cap';
  end if;

  return new;
end;
$$;

create or replace function public.assert_team_memberships_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap integer := public.team_memberships_cap();
  v_count integer;
begin
  if exists (
    select 1
    from public.teams as t
    where t.id = new.team_id
      and t.owner_id = new.user_id
  ) then
    return new;
  end if;

  perform 1 from public.profiles as pr where pr.id = new.user_id for no key update;

  select count(*)::integer
  into v_count
  from public.team_members as m
  where m.user_id = new.user_id;

  if v_count >= v_cap then
    raise exception 'A user may join at most % Teams', v_cap
      using errcode = 'P0001', hint = 'team_memberships_cap';
  end if;

  return new;
end;
$$;
