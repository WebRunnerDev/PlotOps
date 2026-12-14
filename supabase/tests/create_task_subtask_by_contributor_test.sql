-- #505: create_task with parent_id creates a Subtask, so it needs the right to
-- create Subtasks (Contributor+, as create_subtask) rather than the right to
-- create root Tasks (Manager+). Without parent_id it stays Manager+.
-- The Subtask is inserted already linked and placed as set_task_parent places
-- a linked Task: the Parent's Board and open Sprint, the column matched by name.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

select set_config('test.owner', 'd6111111-1111-1111-1111-111111111111', true);
select set_config('test.contributor', 'd6222222-2222-2222-2222-222222222222', true);
select set_config('test.viewer', 'd6333333-3333-3333-3333-333333333333', true);
select set_config('test.team', 'd6444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'd6555555-5555-5555-5555-555555555555', true);
select set_config('test.parent', 'd6666666-6666-6666-6666-666666666661', true);
select set_config('test.parent_in_sprint', 'd6666666-6666-6666-6666-666666666662', true);
select set_config('test.foreign_parent', 'd6666666-6666-6666-6666-666666666663', true);
select set_config('test.sprint', 'd6777777-7777-7777-7777-777777777771', true);
select set_config('test.other_board_sprint', 'd6777777-7777-7777-7777-777777777772', true);
select set_config('test.other_board', 'd6888888-8888-8888-8888-888888888881', true);
select set_config('test.other_project', 'd6555555-5555-5555-5555-555555555556', true);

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
    (current_setting('test.owner')::uuid, 'subtask-rpc-owner@test.com'),
    (current_setting('test.contributor')::uuid, 'subtask-rpc-contributor@test.com'),
    (current_setting('test.viewer')::uuid, 'subtask-rpc-viewer@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'subtask-rpc-owner'),
  (current_setting('test.contributor')::uuid, 'subtask-rpc-contributor'),
  (current_setting('test.viewer')::uuid, 'subtask-rpc-viewer')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Subtask RPC Team'
);

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.contributor')::uuid, 'contributor'),
  (current_setting('test.team')::uuid, current_setting('test.viewer')::uuid, 'viewer');

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Subtask RPC Fixture',
  'subtask-rpc-fixture'
);

-- The Project's default Board: To Do (todo), In Progress (in_progress),
-- In Review (in_review), Done (done).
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

-- Its "In Progress" column has another id than the default Board's.
insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.other_board')::uuid,
  current_setting('test.project')::uuid,
  'Second Board',
  1
);

insert into public.board_columns (id, board_id, project_id, name, position)
values
  ('backlog', current_setting('test.other_board')::uuid, current_setting('test.project')::uuid, 'Backlog', 0),
  ('doing', current_setting('test.other_board')::uuid, current_setting('test.project')::uuid, 'In Progress', 1);

insert into public.sprints (id, board_id, project_id, name, state)
values
  (
    current_setting('test.sprint')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Draft Sprint', 'draft'
  ),
  (
    current_setting('test.other_board_sprint')::uuid,
    current_setting('test.other_board')::uuid,
    current_setting('test.project')::uuid,
    'Draft Sprint on the Second Board', 'draft'
  );

-- Another Project of the same Team, so the Contributor may edit there too.
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.other_project')::uuid,
  current_setting('test.team')::uuid,
  'Subtask RPC Other Project',
  'subtask-rpc-other-project'
);

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type,
  sprint_id, sprint_position
)
values
  (
    current_setting('test.parent')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Parent in the Backlog', 'todo', 0,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.parent_in_sprint')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Parent in a Draft Sprint', 'todo', 1,
    current_setting('test.owner')::uuid, 'task',
    current_setting('test.sprint')::uuid, 0
  ),
  (
    current_setting('test.foreign_parent')::uuid,
    current_setting('test.other_project')::uuid,
    (
      select b.id
      from public.boards as b
      where b.project_id = current_setting('test.other_project')::uuid
      limit 1
    ),
    'Parent in another Project', 'todo', 0,
    current_setting('test.owner')::uuid, 'task', null, null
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

select pg_temp.as_user(current_setting('test.contributor')::uuid);

-- ---------------------------------------------------------------------------
-- Contributor: a Subtask yes, a root Task no
-- ---------------------------------------------------------------------------

select set_config(
  'test.created',
  public.create_task(
    current_setting('test.board')::uuid,
    'Subtask by a Contributor',
    jsonb_build_object('parent_id', current_setting('test.parent'), 'status', 'in_review')
  )::text,
  true
);

select is(
  (select t.parent_id from public.tasks as t where t.id = current_setting('test.created')::uuid),
  current_setting('test.parent')::uuid,
  'A Contributor creates a Subtask with create_task and parent_id'
);

select is(
  (select t.status from public.tasks as t where t.id = current_setting('test.created')::uuid),
  'in_review',
  'The Contributor''s Subtask keeps the requested status'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Root Task by a Contributor')$$,
    current_setting('test.board')
  ),
  '42501',
  'Only Manager+ can create Tasks',
  'A Contributor still cannot create a root Task with create_task'
);

select set_config('test.parent_for_viewer', current_setting('test.parent'), true);

select pg_temp.as_user(current_setting('test.viewer')::uuid);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Subtask by a Viewer', %L::jsonb)$$,
    current_setting('test.board'),
    jsonb_build_object('parent_id', current_setting('test.parent_for_viewer'))
  ),
  '42501',
  'Only Contributor+ can create Subtasks',
  'A Viewer cannot create a Subtask with create_task'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

-- ---------------------------------------------------------------------------
-- Placement, as set_task_parent places a linked Task
-- ---------------------------------------------------------------------------

select set_config(
  'test.in_sprint',
  public.create_task(
    current_setting('test.board')::uuid,
    'Subtask of a Parent in a Sprint',
    jsonb_build_object('parent_id', current_setting('test.parent_in_sprint'))
  )::text,
  true
);

select is(
  (select t.sprint_id from public.tasks as t where t.id = current_setting('test.in_sprint')::uuid),
  current_setting('test.sprint')::uuid,
  'The Contributor''s Subtask joins its Parent''s Draft Sprint'
);

select set_config(
  'test.from_other_board',
  public.create_task(
    current_setting('test.other_board')::uuid,
    'Subtask asked for on another Board',
    jsonb_build_object('parent_id', current_setting('test.parent'), 'status', 'doing')
  )::text,
  true
);

select is(
  (
    select t.board_id
    from public.tasks as t
    where t.id = current_setting('test.from_other_board')::uuid
  ),
  current_setting('test.board')::uuid,
  'A Subtask asked for on another Board lands on its Parent''s Board'
);

select is(
  (
    select t.status
    from public.tasks as t
    where t.id = current_setting('test.from_other_board')::uuid
  ),
  'in_progress',
  'It takes the Parent''s Board column with the same name'
);

select set_config('test.parent_for_foreign_sprint', current_setting('test.parent'), true);

select set_config(
  'test.with_foreign_sprint',
  public.create_task(
    current_setting('test.other_board')::uuid,
    'Subtask asked for in a Sprint of another Board',
    jsonb_build_object(
      'parent_id', current_setting('test.parent_for_foreign_sprint'),
      'sprint_id', current_setting('test.other_board_sprint')
    )
  )::text,
  true
);

select is(
  (
    select t.sprint_id
    from public.tasks as t
    where t.id = current_setting('test.with_foreign_sprint')::uuid
  ),
  null,
  'A Sprint of another Board is dropped when the Subtask lands on its Parent''s Board'
);

select is(
  (
    select count(*)::integer
    from public.activity_log as a
    where a.task_id = current_setting('test.parent')::uuid
      and a.metadata -> 'changes' -> 0 ->> 'field' = 'subtask'
      and a.metadata -> 'changes' -> 0 -> 'to' ->> 'key' = (
        select t.task_key
        from public.tasks as t
        where t.id = current_setting('test.created')::uuid
      )
  ),
  1,
  'The Parent''s activity records the new Subtask'
);

select is(
  (
    select count(*)::integer
    from public.activity_log as a
    where a.task_id = current_setting('test.created')::uuid
      and a.metadata -> 'changes' -> 0 ->> 'field' = 'parent'
      and a.metadata -> 'changes' -> 0 -> 'to' ->> 'key' = (
        select t.task_key
        from public.tasks as t
        where t.id = current_setting('test.parent')::uuid
      )
  ),
  1,
  'The Subtask''s activity records its Parent Task'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Subtask across Projects', %L::jsonb)$$,
    current_setting('test.board'),
    jsonb_build_object('parent_id', current_setting('test.foreign_parent'))
  ),
  'P0001',
  'Parent Task and Subtask must be in the same Project',
  'A Parent in another Project is refused'
);

-- ---------------------------------------------------------------------------
-- The Estimate stays Manager+ on a new Subtask
-- ---------------------------------------------------------------------------

select set_config('test.parent_for_estimate', current_setting('test.parent'), true);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Subtask with an Estimate', %L::jsonb)$$,
    current_setting('test.board'),
    jsonb_build_object('parent_id', current_setting('test.parent_for_estimate'), 'estimate', 5)
  ),
  '42501',
  'Only Manager+ can edit an Estimate',
  'A Contributor cannot give a new Subtask an Estimate through create_task'
);

select throws_ok(
  format(
    $$insert into public.tasks (
        project_id, board_id, parent_id, title, status, position, author_id,
        task_type, estimate
      )
      values (%L::uuid, %L::uuid, %L::uuid, 'Inserted Subtask with an Estimate',
        'todo', 99, %L::uuid, 'task', 5)$$,
    current_setting('test.project'),
    current_setting('test.board'),
    current_setting('test.parent_for_estimate'),
    current_setting('test.contributor')
  ),
  '42501',
  'Only Manager+ can edit an Estimate',
  'A Contributor cannot insert a Subtask with an Estimate straight into tasks'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select set_config(
  'test.estimated_by_owner',
  public.create_task(
    current_setting('test.board')::uuid,
    'Subtask estimated by the Owner',
    jsonb_build_object('parent_id', current_setting('test.parent_for_estimate'), 'estimate', 5)
  )::text,
  true
);

select is(
  (
    select t.estimate
    from public.tasks as t
    where t.id = current_setting('test.estimated_by_owner')::uuid
  ),
  5,
  'Manager+ still gives a new Subtask an Estimate through create_task'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select * from finish();
rollback;
