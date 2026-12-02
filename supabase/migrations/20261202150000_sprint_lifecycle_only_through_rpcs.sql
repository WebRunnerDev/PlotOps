-- #442 DB-10: a Sprint's lifecycle can no longer be skipped by a direct write.
--
-- 20260804131333 granted authenticated full INSERT / UPDATE on sprints and
-- INSERT on sprint_events, and the policies checked only Manager+. A Manager
-- could PATCH a Sprint straight to 'closed' or 'active', rewrite the Commitment
-- (committed_task_ids) or the Sprint completion snapshot (completed_task_ids),
-- create a Sprint that is already Active or Closed, or write fake Sprint events.
-- Each of these changes the Sprint report and Velocity. sprints.board_id is
-- already fixed by reject_parent_key_change (20261201140000).
--
-- Now:
--   * authenticated may UPDATE only name, goal, starts_on and ends_on;
--   * a new Sprint must be a plain Draft: state 'draft', empty Commitment and
--     completion, no started / closed / canceled time (sprints_insert policy).
--     The SPA creates Sprints this way already (createDraftSprint);
--   * authenticated may no longer INSERT, UPDATE or DELETE sprint_events.
--     Events are written by start_sprint, close_sprint, cancel_sprint and the
--     tasks_sprint_scope_events trigger (security definer since 20261130150000).
--     There were no UPDATE / DELETE policies, so those grants did nothing;
--     sprint_events rows are still deleted by the cascade from sprints;
--   * start_sprint, close_sprint and cancel_sprint become security definer. They
--     write state and the snapshots, which the caller can no longer write, and
--     they check can_manage_board for the caller (auth.uid()). Bodies are
--     unchanged except for that check: can_manage_board returns NULL, not
--     false, for a user outside the Team, and `if not NULL` does not raise.
--     Under security invoker RLS hid the Sprint from such a user first; under
--     security definer it does not, so the check is now `is not true`.
--     A caller outside the Team now gets 'Only managers can ...' (42501)
--     instead of 'Sprint not found' (P0002). An unknown id still gets P0002.

revoke update on public.sprints from anon, authenticated;
grant update (name, goal, starts_on, ends_on) on public.sprints to authenticated;

drop policy if exists sprints_insert on public.sprints;
create policy sprints_insert on public.sprints
  for insert to authenticated
  with check (
    public.can_manage_board(project_id)
    and state = 'draft'
    and committed_task_ids = '{}'::uuid[]
    and completed_task_ids = '{}'::uuid[]
    and started_at is null
    and closed_at is null
    and canceled_at is null
  );

revoke insert, update, delete on public.sprint_events from anon, authenticated;
drop policy if exists sprint_events_insert on public.sprint_events;

create or replace function public.start_sprint(
  p_sprint_id uuid,
  p_starts_on date,
  p_ends_on date
)
returns public.sprints
language plpgsql
security definer
set search_path = ''
as $$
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
    raise exception 'Only managers can start a sprint'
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
$$;

create or replace function public.close_sprint(
  p_sprint_id uuid,
  p_completed_task_ids uuid[],
  p_carryover_by_task_id jsonb default '{}'::jsonb
)
returns public.sprints
language plpgsql
security definer
set search_path = ''
as $$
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
    raise exception 'Only managers can close a sprint'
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
$$;

create or replace function public.cancel_sprint(p_sprint_id uuid)
returns public.sprints
language plpgsql
security definer
set search_path = ''
as $$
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
    raise exception 'Only managers can cancel a sprint'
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
$$;

revoke all on function public.start_sprint(uuid, date, date) from public, anon;
revoke all on function public.close_sprint(uuid, uuid[], jsonb) from public, anon;
revoke all on function public.cancel_sprint(uuid) from public, anon;

grant execute on function public.start_sprint(uuid, date, date) to authenticated;
grant execute on function public.close_sprint(uuid, uuid[], jsonb) to authenticated;
grant execute on function public.cancel_sprint(uuid) to authenticated;
