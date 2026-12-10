-- Grants on sprints / sprint_events.
-- #442 DB-10: clients edit only a Sprint's name, goal and dates. Its state and
-- Commitment / completion snapshots change only through start_sprint,
-- close_sprint and cancel_sprint; Sprint events are written only by those RPCs
-- and the scope-change trigger.
begin;
create extension if not exists pgtap with schema extensions;

select plan(34);

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

select ok(
  has_table_privilege('authenticated', 'public.sprints', 'SELECT'),
  'authenticated can SELECT sprints'
);
select ok(
  has_table_privilege('authenticated', 'public.sprints', 'INSERT'),
  'authenticated can INSERT sprints'
);
select ok(
  has_table_privilege('authenticated', 'public.sprints', 'DELETE'),
  'authenticated can DELETE sprints'
);
select ok(
  not has_table_privilege('authenticated', 'public.sprints', 'UPDATE'),
  'authenticated has no table-wide UPDATE on sprints'
);

select ok(
  has_column_privilege('authenticated', 'public.sprints', c, 'UPDATE'),
  format('authenticated can UPDATE sprints.%s', c)
)
from unnest(array['name', 'goal', 'starts_on', 'ends_on']) as c;

select ok(
  not has_column_privilege('authenticated', 'public.sprints', c, 'UPDATE'),
  format('authenticated cannot UPDATE sprints.%s', c)
)
from unnest(array[
  'state', 'committed_task_ids', 'completed_task_ids',
  'started_at', 'closed_at', 'canceled_at',
  'board_id', 'project_id', 'created_by'
]) as c;

select ok(
  has_table_privilege('authenticated', 'public.sprint_events', 'SELECT'),
  'authenticated can SELECT sprint_events'
);
select ok(
  not has_table_privilege('authenticated', 'public.sprint_events', p),
  format('authenticated cannot %s sprint_events', p)
)
from unnest(array['INSERT', 'UPDATE', 'DELETE']) as p;

-- ---------------------------------------------------------------------------
-- Fixture
-- ---------------------------------------------------------------------------

select set_config('test.owner', 'a7111111-1111-1111-1111-111111111111', true);
select set_config('test.contributor', 'a7222222-2222-2222-2222-222222222222', true);
select set_config('test.outsider', 'a7333333-3333-3333-3333-333333333333', true);
select set_config('test.team', 'a7444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'a7555555-5555-5555-5555-555555555555', true);
select set_config('test.task', 'a7666666-6666-6666-6666-666666666661', true);
select set_config('test.sprint', 'a7777777-7777-7777-7777-777777777771', true);
select set_config('test.sprint_cancel', 'a7777777-7777-7777-7777-777777777772', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  u.id, 'authenticated', 'authenticated', u.email,
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
from (
  values
    (current_setting('test.owner')::uuid, 'sprint-grants-owner@test.com'),
    (current_setting('test.contributor')::uuid, 'sprint-grants-contributor@test.com'),
    (current_setting('test.outsider')::uuid, 'sprint-grants-outsider@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'sprint-grants-owner'),
  (current_setting('test.contributor')::uuid, 'sprint-grants-contributor'),
  (current_setting('test.outsider')::uuid, 'sprint-grants-outsider')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Sprint Grants Team'
);

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.contributor')::uuid,
  'contributor'
);

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Sprint Grants Fixture',
  'sprint-grants-fixture'
);

select set_config(
  'test.board',
  (
    select b.id::text
    from public.boards as b
    where b.project_id = current_setting('test.project')::uuid
    limit 1
  ),
  true
);

insert into public.sprints (id, board_id, project_id, name, state)
values
  (
    current_setting('test.sprint')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Lifecycle Sprint', 'draft'
  ),
  (
    current_setting('test.sprint_cancel')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Sprint to cancel', 'draft'
  );

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type,
  sprint_id, sprint_position
)
values (
  current_setting('test.task')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.board')::uuid,
  'Sprint member', 'todo', 0,
  current_setting('test.owner')::uuid, 'task',
  current_setting('test.sprint')::uuid, 0
);

create or replace function pg_temp.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', uid::text, 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';
end;
$$;

-- ---------------------------------------------------------------------------
-- Direct writes by a Manager+ (the Owner)
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format(
    $$update public.sprints
      set name = 'Renamed', goal = 'Ship it', starts_on = current_date, ends_on = current_date + 13
      where id = %L::uuid$$,
    current_setting('test.sprint')
  ),
  'A Manager can edit a Sprint''s name, goal and dates'
);

select throws_ok(
  format(
    $$update public.sprints set state = 'closed' where id = %L::uuid$$,
    current_setting('test.sprint')
  ),
  '42501',
  null,
  'A Manager cannot change a Sprint''s state directly'
);

select throws_ok(
  format(
    $$update public.sprints set committed_task_ids = '{}', completed_task_ids = '{}' where id = %L::uuid$$,
    current_setting('test.sprint')
  ),
  '42501',
  null,
  'A Manager cannot rewrite Commitment or completion directly'
);

select lives_ok(
  format(
    $$insert into public.sprints (board_id, project_id, name, state)
      values (%L::uuid, %L::uuid, 'New Draft', 'draft')$$,
    current_setting('test.board'),
    current_setting('test.project')
  ),
  'A Manager can create a Draft Sprint'
);

select throws_ok(
  format(
    $$insert into public.sprints (board_id, project_id, name, state, starts_on, ends_on)
      values (%L::uuid, %L::uuid, 'Born Active', 'active', current_date, current_date + 13)$$,
    current_setting('test.board'),
    current_setting('test.project')
  ),
  '42501',
  null,
  'A Manager cannot create a Sprint that is already Active'
);

select throws_ok(
  format(
    $$insert into public.sprints (board_id, project_id, name, state, completed_task_ids)
      values (%L::uuid, %L::uuid, 'Pre-filled Draft', 'draft', array[%L::uuid])$$,
    current_setting('test.board'),
    current_setting('test.project'),
    current_setting('test.task')
  ),
  '42501',
  null,
  'A Manager cannot create a Draft with a completion snapshot'
);

select throws_ok(
  format(
    $$insert into public.sprint_events (sprint_id, project_id, event_type)
      values (%L::uuid, %L::uuid, 'closed')$$,
    current_setting('test.sprint'),
    current_setting('test.project')
  ),
  '42501',
  null,
  'A Manager cannot write Sprint events directly'
);

-- ---------------------------------------------------------------------------
-- Lifecycle RPCs still work (security definer, own Role checks)
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  format(
    'select public.start_sprint(%L::uuid, current_date, current_date + 13)',
    current_setting('test.sprint')
  ),
  '42501',
  'Only Manager+ can start a Sprint',
  'A Contributor cannot start a Sprint'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select is(
  (
    select s.committed_task_ids
    from public.start_sprint(
      current_setting('test.sprint')::uuid,
      current_date,
      current_date + 13
    ) as s
  ),
  array[current_setting('test.task')::uuid],
  'start_sprint moves the Sprint to Active and records Commitment'
);

select is(
  (
    select s.completed_task_ids
    from public.close_sprint(
      current_setting('test.sprint')::uuid,
      array[current_setting('test.task')::uuid],
      '{}'::jsonb
    ) as s
  ),
  array[current_setting('test.task')::uuid],
  'close_sprint closes the Sprint and records completion'
);

select is(
  (select s.state from public.cancel_sprint(current_setting('test.sprint_cancel')::uuid) as s),
  'canceled',
  'cancel_sprint cancels a Draft'
);

select is(
  (
    select array_agg(e.event_type order by e.event_type)
    from public.sprint_events as e
    where e.sprint_id = current_setting('test.sprint')::uuid
  ),
  array['closed', 'started'],
  'The lifecycle RPCs record their Sprint events'
);

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select throws_ok(
  format(
    'select public.cancel_sprint(%L::uuid)',
    current_setting('test.sprint_cancel')
  ),
  '42501',
  null,
  'A user outside the Team cannot run the lifecycle RPCs'
);

select * from finish();
rollback;
