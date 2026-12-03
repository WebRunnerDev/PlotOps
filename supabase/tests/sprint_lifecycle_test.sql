-- #433: the Sprint lifecycle RPCs and the Sprint membership guard.
-- assign_tasks_to_sprint, start_sprint, close_sprint (per-Task Carryover to a
-- Draft or Active Sprint or the Backlog; completed Tasks keep their sprint_id,
-- ADR 0021) and cancel_sprint, with Role checks and Team isolation.
-- Privileges and direct writes are in sprints_grants_test.sql; the lock a joining
-- Task takes is in sprint_membership_locks_the_sprint_test.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(29);

select set_config('test.owner', 'c3111111-1111-1111-1111-111111111111', true);
select set_config('test.manager', 'c3222222-2222-2222-2222-222222222222', true);
select set_config('test.contributor', 'c3333333-3333-3333-3333-333333333333', true);
select set_config('test.other_owner', 'c3444444-4444-4444-4444-444444444444', true);
select set_config('test.team', 'c3555555-5555-5555-5555-555555555551', true);
select set_config('test.other_team', 'c3555555-5555-5555-5555-555555555552', true);
select set_config('test.project', 'c3666666-6666-6666-6666-666666666661', true);
select set_config('test.other_project', 'c3666666-6666-6666-6666-666666666662', true);
-- Sprints on the Team's Board.
select set_config('test.sprint', 'c3777777-7777-7777-7777-777777777771', true);
select set_config('test.next_draft', 'c3777777-7777-7777-7777-777777777772', true);
select set_config('test.next_active', 'c3777777-7777-7777-7777-777777777773', true);
-- A Draft Sprint in the other Team.
select set_config('test.other_sprint', 'c3777777-7777-7777-7777-777777777774', true);
-- A second Board in the Team's Project, with a Draft Sprint of its own.
select set_config('test.second_board', 'c3999999-9999-9999-9999-999999999991', true);
select set_config('test.second_board_sprint', 'c3777777-7777-7777-7777-777777777775', true);
-- Tasks.
select set_config('test.done', 'c3888888-8888-8888-8888-888888888881', true);
select set_config('test.to_draft', 'c3888888-8888-8888-8888-888888888882', true);
select set_config('test.to_active', 'c3888888-8888-8888-8888-888888888883', true);
select set_config('test.to_backlog', 'c3888888-8888-8888-8888-888888888884', true);
select set_config('test.other_task', 'c3888888-8888-8888-8888-888888888885', true);
select set_config('test.mover', 'c3888888-8888-8888-8888-888888888886', true);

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
    (current_setting('test.owner')::uuid, 'sprint-lifecycle-owner@test.com'),
    (current_setting('test.manager')::uuid, 'sprint-lifecycle-manager@test.com'),
    (current_setting('test.contributor')::uuid, 'sprint-lifecycle-contributor@test.com'),
    (current_setting('test.other_owner')::uuid, 'sprint-lifecycle-other@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'sprint-lifecycle-owner'),
  (current_setting('test.manager')::uuid, 'sprint-lifecycle-manager'),
  (current_setting('test.contributor')::uuid, 'sprint-lifecycle-contributor'),
  (current_setting('test.other_owner')::uuid, 'sprint-lifecycle-other')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values
  (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Sprint Lifecycle Team'),
  (current_setting('test.other_team')::uuid, current_setting('test.other_owner')::uuid, 'Other Team');

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.manager')::uuid, 'manager'),
  (current_setting('test.team')::uuid, current_setting('test.contributor')::uuid, 'contributor');

insert into public.projects (id, team_id, name, slug)
values
  (current_setting('test.project')::uuid, current_setting('test.team')::uuid, 'Sprint Lifecycle', 'sprint-lifecycle'),
  (current_setting('test.other_project')::uuid, current_setting('test.other_team')::uuid, 'Other Project', 'sprint-lifecycle-other');

select set_config(
  'test.board',
  (select b.id::text from public.boards as b where b.project_id = current_setting('test.project')::uuid limit 1),
  true
);
select set_config(
  'test.other_board',
  (select b.id::text from public.boards as b where b.project_id = current_setting('test.other_project')::uuid limit 1),
  true
);

insert into public.boards (id, project_id, name, position)
values (current_setting('test.second_board')::uuid, current_setting('test.project')::uuid, 'Second Board', 1);

insert into public.board_columns (id, board_id, project_id, name, position)
values ('todo', current_setting('test.second_board')::uuid, current_setting('test.project')::uuid, 'To Do', 0);

insert into public.sprints (id, board_id, project_id, name, state, starts_on, ends_on)
values
  (current_setting('test.second_board_sprint')::uuid, current_setting('test.second_board')::uuid, current_setting('test.project')::uuid, 'Second Board Sprint', 'draft', null, null),
  (current_setting('test.sprint')::uuid, current_setting('test.board')::uuid, current_setting('test.project')::uuid, 'Sprint 1', 'draft', null, null),
  (current_setting('test.next_draft')::uuid, current_setting('test.board')::uuid, current_setting('test.project')::uuid, 'Sprint 2 (Draft)', 'draft', null, null),
  (current_setting('test.next_active')::uuid, current_setting('test.board')::uuid, current_setting('test.project')::uuid, 'Sprint 3 (Active)', 'active', current_date, current_date + 13),
  (current_setting('test.other_sprint')::uuid, current_setting('test.other_board')::uuid, current_setting('test.other_project')::uuid, 'Other Team Sprint', 'draft', null, null);

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
values
  (current_setting('test.done')::uuid, current_setting('test.project')::uuid, current_setting('test.board')::uuid, 'Done in the Sprint', 'todo', 0, current_setting('test.owner')::uuid, 'task'),
  (current_setting('test.to_draft')::uuid, current_setting('test.project')::uuid, current_setting('test.board')::uuid, 'Carried to the Draft', 'todo', 1, current_setting('test.owner')::uuid, 'task'),
  (current_setting('test.to_active')::uuid, current_setting('test.project')::uuid, current_setting('test.board')::uuid, 'Carried to the Active Sprint', 'todo', 2, current_setting('test.owner')::uuid, 'task'),
  (current_setting('test.to_backlog')::uuid, current_setting('test.project')::uuid, current_setting('test.board')::uuid, 'Carried to the Backlog', 'todo', 3, current_setting('test.owner')::uuid, 'task'),
  (current_setting('test.other_task')::uuid, current_setting('test.other_project')::uuid, current_setting('test.other_board')::uuid, 'Other Team Task', 'todo', 0, current_setting('test.other_owner')::uuid, 'task');

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type,
  sprint_id, sprint_position
)
values (
  current_setting('test.mover')::uuid, current_setting('test.project')::uuid, current_setting('test.board')::uuid,
  'Moved to the Second Board', 'todo', 4, current_setting('test.owner')::uuid, 'task',
  current_setting('test.next_draft')::uuid, 0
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

create or replace function pg_temp.sprint_of(p_task text)
returns uuid
language sql
security definer
as $$
  select t.sprint_id from public.tasks as t where t.id = p_task::uuid;
$$;

create or replace function pg_temp.assign_sql(p_task text, p_sprint text, p_position integer)
returns text
language sql
as $$
  select format(
    'select public.assign_tasks_to_sprint(%L::jsonb)',
    jsonb_build_array(
      jsonb_build_object('taskId', p_task, 'sprintId', p_sprint, 'sprintPosition', p_position)
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- assign_tasks_to_sprint: Manager+ only, own Team, open Sprints on the Board
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  pg_temp.assign_sql(current_setting('test.done'), current_setting('test.sprint'), 0),
  '42501',
  'Only managers can change sprint membership',
  'A Contributor cannot add a Task to a Sprint'
);

select pg_temp.as_user(current_setting('test.other_owner')::uuid);

select throws_ok(
  pg_temp.assign_sql(current_setting('test.done'), current_setting('test.other_sprint'), 0),
  'P0002',
  'Task not found',
  'The Owner of another Team cannot move this Team''s Task'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select throws_ok(
  pg_temp.assign_sql(current_setting('test.done'), current_setting('test.other_sprint'), 0),
  '23503',
  'Sprint not found',
  'A Manager cannot put a Task into another Team''s Sprint'
);

select throws_ok(
  pg_temp.assign_sql(current_setting('test.done'), current_setting('test.second_board_sprint'), 0),
  '23514',
  'Task sprint must belong to the same board',
  'A Manager cannot put a Task into a Sprint of another Board in the Team'
);

update public.tasks
set board_id = current_setting('test.second_board')::uuid
where id = current_setting('test.mover')::uuid;

select is(
  pg_temp.sprint_of(current_setting('test.mover')),
  null::uuid,
  'Moving a Task to another Board takes it out of its Sprint'
);

select lives_ok(
  format(
    'select public.assign_tasks_to_sprint(%L::jsonb)',
    jsonb_build_array(
      jsonb_build_object('taskId', current_setting('test.done'), 'sprintId', current_setting('test.sprint'), 'sprintPosition', 0),
      jsonb_build_object('taskId', current_setting('test.to_draft'), 'sprintId', current_setting('test.sprint'), 'sprintPosition', 1),
      jsonb_build_object('taskId', current_setting('test.to_active'), 'sprintId', current_setting('test.sprint'), 'sprintPosition', 2),
      jsonb_build_object('taskId', current_setting('test.to_backlog'), 'sprintId', current_setting('test.sprint'), 'sprintPosition', 3)
    )
  ),
  'A Manager adds several Tasks to a Draft Sprint in one call'
);

select results_eq(
  format(
    $$select t.id from public.tasks as t where t.sprint_id = %L::uuid order by t.sprint_position$$,
    current_setting('test.sprint')
  ),
  format(
    $$values (%L::uuid), (%L::uuid), (%L::uuid), (%L::uuid)$$,
    current_setting('test.done'),
    current_setting('test.to_draft'),
    current_setting('test.to_active'),
    current_setting('test.to_backlog')
  ),
  'The Tasks join the Sprint in the given order'
);

-- ---------------------------------------------------------------------------
-- start_sprint
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.other_owner')::uuid);

select throws_ok(
  format(
    'select public.start_sprint(%L::uuid, current_date, current_date + 13)',
    current_setting('test.sprint')
  ),
  '42501',
  'Only managers can start a sprint',
  'The Owner of another Team cannot start this Team''s Sprint'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select throws_ok(
  format(
    'select public.start_sprint(%L::uuid, current_date + 1, current_date)',
    current_setting('test.sprint')
  ),
  '23514',
  'Active sprint requires valid start and end dates',
  'start_sprint refuses an end date before the start'
);

select is(
  (
    select s.committed_task_ids
    from public.start_sprint(current_setting('test.sprint')::uuid, current_date, current_date + 13) as s
  ),
  array[
    current_setting('test.done')::uuid,
    current_setting('test.to_draft')::uuid,
    current_setting('test.to_active')::uuid,
    current_setting('test.to_backlog')::uuid
  ],
  'start_sprint commits the Sprint''s Tasks in Sprint order'
);

select throws_ok(
  format(
    'select public.start_sprint(%L::uuid, current_date, current_date + 13)',
    current_setting('test.sprint')
  ),
  'P0001',
  'Only draft sprints can be started',
  'An Active Sprint cannot be started again'
);

-- ---------------------------------------------------------------------------
-- close_sprint: Role checks and Carryover targets
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  format('select public.close_sprint(%L::uuid, %L::uuid[], %L::jsonb)', current_setting('test.sprint'), '{}', '{}'),
  '42501',
  'Only managers can close a sprint',
  'A Contributor cannot close a Sprint'
);

select pg_temp.as_user(current_setting('test.other_owner')::uuid);

select throws_ok(
  format('select public.close_sprint(%L::uuid, %L::uuid[], %L::jsonb)', current_setting('test.sprint'), '{}', '{}'),
  '42501',
  'Only managers can close a sprint',
  'The Owner of another Team cannot close this Team''s Sprint'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select throws_ok(
  format(
    'select public.close_sprint(%L::uuid, %L::uuid[], %L::jsonb)',
    current_setting('test.sprint'),
    '{}',
    jsonb_build_object(current_setting('test.to_draft'), current_setting('test.other_sprint'))
  ),
  '23514',
  'Carryover sprint must be on the same board',
  'Carryover into another Team''s Sprint is refused'
);

select throws_ok(
  format(
    'select public.close_sprint(%L::uuid, %L::uuid[], %L::jsonb)',
    current_setting('test.sprint'),
    '{}',
    jsonb_build_object(current_setting('test.to_draft'), current_setting('test.sprint'))
  ),
  '23514',
  'Carryover target cannot be the sprint being closed',
  'Carryover into the Sprint being closed is refused'
);

-- ---------------------------------------------------------------------------
-- close_sprint: completed stay, each incomplete Task goes where it is sent
-- ---------------------------------------------------------------------------

select is(
  (
    select s.completed_task_ids
    from public.close_sprint(
      current_setting('test.sprint')::uuid,
      array[current_setting('test.done')::uuid],
      jsonb_build_object(
        current_setting('test.to_draft'), current_setting('test.next_draft'),
        current_setting('test.to_active'), current_setting('test.next_active'),
        current_setting('test.to_backlog'), null
      )
    ) as s
  ),
  array[current_setting('test.done')::uuid],
  'close_sprint records the completed Tasks'
);

select is(
  (select s.state from public.sprints as s where s.id = current_setting('test.sprint')::uuid),
  'closed',
  'The Sprint is Closed'
);

select is(
  pg_temp.sprint_of(current_setting('test.done')),
  current_setting('test.sprint')::uuid,
  'A completed Task keeps its sprint_id on the Closed Sprint (ADR 0021)'
);

select is(
  pg_temp.sprint_of(current_setting('test.to_draft')),
  current_setting('test.next_draft')::uuid,
  'An incomplete Task carried to a Draft Sprint joins it'
);

select is(
  pg_temp.sprint_of(current_setting('test.to_active')),
  current_setting('test.next_active')::uuid,
  'An incomplete Task carried to an Active Sprint joins it'
);

select is(
  pg_temp.sprint_of(current_setting('test.to_backlog')),
  null::uuid,
  'An incomplete Task with no target goes to the Backlog'
);

select is(
  (
    select e.payload
    from public.sprint_events as e
    where e.sprint_id = current_setting('test.sprint')::uuid
      and e.event_type = 'closed'
  ),
  jsonb_build_object(
    'committed_count', 4,
    'completed_count', 1,
    'incomplete_count', 3,
    'carryover_by_task_id', jsonb_build_object(
      current_setting('test.to_draft'), current_setting('test.next_draft'),
      current_setting('test.to_active'), current_setting('test.next_active'),
      current_setting('test.to_backlog'), null
    )
  ),
  'The closed event records the counts and each Task''s Carryover'
);

-- ---------------------------------------------------------------------------
-- A Closed Sprint takes no new Tasks
-- ---------------------------------------------------------------------------

select throws_ok(
  pg_temp.assign_sql(current_setting('test.to_backlog'), current_setting('test.sprint'), 9),
  '23514',
  'Tasks can only join draft or active sprints',
  'A Task cannot be added to a Closed Sprint'
);

select throws_ok(
  format(
    'select public.close_sprint(%L::uuid, %L::uuid[], %L::jsonb)',
    current_setting('test.next_active'),
    '{}',
    jsonb_build_object(current_setting('test.to_active'), current_setting('test.sprint'))
  ),
  '23514',
  'Carryover target must be a draft or active sprint',
  'Carryover into a Closed Sprint is refused'
);

-- ---------------------------------------------------------------------------
-- cancel_sprint
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  format('select public.cancel_sprint(%L::uuid)', current_setting('test.next_active')),
  '42501',
  'Only managers can cancel a sprint',
  'A Contributor cannot cancel a Sprint'
);

select pg_temp.as_user(current_setting('test.other_owner')::uuid);

select throws_ok(
  format('select public.cancel_sprint(%L::uuid)', current_setting('test.next_active')),
  '42501',
  'Only managers can cancel a sprint',
  'The Owner of another Team cannot cancel this Team''s Sprint'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select is(
  (select s.state from public.cancel_sprint(current_setting('test.next_active')::uuid) as s),
  'canceled',
  'A Manager cancels an Active Sprint'
);

select is(
  pg_temp.sprint_of(current_setting('test.to_active')),
  null::uuid,
  'Canceling a Sprint returns its Tasks to the Backlog'
);

select throws_ok(
  format('select public.cancel_sprint(%L::uuid)', current_setting('test.sprint')),
  'P0001',
  'Only draft or active sprints can be canceled',
  'A Closed Sprint cannot be canceled'
);

select * from finish();
rollback;
