-- #444 CL-4: move_task_tree_to_board moves a Task and its Subtasks to another
-- Board, and optionally into a Draft / Active Sprint there, in one
-- transaction. A refused step fails the whole call (nothing has moved).
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

select set_config('test.owner', 'd6111111-1111-1111-1111-111111111111', true);
select set_config('test.contributor', 'd6222222-2222-2222-2222-222222222222', true);
select set_config('test.viewer', 'd6333333-3333-3333-3333-333333333333', true);
select set_config('test.team', 'd6444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'd6555555-5555-5555-5555-555555555555', true);
select set_config('test.target_board', 'd6888888-8888-8888-8888-888888888881', true);
select set_config('test.parent', 'd6666666-6666-6666-6666-666666666661', true);
select set_config('test.child', 'd6666666-6666-6666-6666-666666666662', true);
select set_config('test.sprint_member', 'd6666666-6666-6666-6666-666666666663', true);
select set_config('test.loner', 'd6666666-6666-6666-6666-666666666664', true);
select set_config('test.stranger', 'd6666666-6666-6666-6666-666666666665', true);
select set_config('test.draft_sprint', 'd6777777-7777-7777-7777-777777777771', true);
select set_config('test.closed_sprint', 'd6777777-7777-7777-7777-777777777772', true);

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
    (current_setting('test.owner')::uuid, 'tree-move-owner@test.com'),
    (current_setting('test.contributor')::uuid, 'tree-move-contributor@test.com'),
    (current_setting('test.viewer')::uuid, 'tree-move-viewer@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'tree-move-owner'),
  (current_setting('test.contributor')::uuid, 'tree-move-contributor'),
  (current_setting('test.viewer')::uuid, 'tree-move-viewer')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Tree Move Team'
);

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.contributor')::uuid, 'contributor'),
  (current_setting('test.team')::uuid, current_setting('test.viewer')::uuid, 'viewer');

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Tree Move Fixture',
  'tree-move-fixture'
);

-- The Project's default Board: todo, in_progress, in_review, done.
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

insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.target_board')::uuid,
  current_setting('test.project')::uuid,
  'Target Board',
  1
);

insert into public.board_columns (id, board_id, project_id, name, position)
values
  ('backlog', current_setting('test.target_board')::uuid, current_setting('test.project')::uuid, 'Backlog', 0),
  ('doing', current_setting('test.target_board')::uuid, current_setting('test.project')::uuid, 'Doing', 1);

insert into public.board_columns (id, board_id, project_id, name, position, is_done)
values
  ('shipped', current_setting('test.target_board')::uuid, current_setting('test.project')::uuid, 'Shipped', 2, true);

insert into public.sprints (id, board_id, project_id, name, state)
values
  (
    current_setting('test.draft_sprint')::uuid,
    current_setting('test.target_board')::uuid,
    current_setting('test.project')::uuid,
    'Draft Sprint', 'draft'
  ),
  (
    current_setting('test.closed_sprint')::uuid,
    current_setting('test.target_board')::uuid,
    current_setting('test.project')::uuid,
    'Closed Sprint', 'closed'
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
    'Parent', 'todo', 0,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.sprint_member')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.target_board')::uuid,
    'Already in the Draft Sprint', 'doing', 0,
    current_setting('test.owner')::uuid, 'task',
    current_setting('test.draft_sprint')::uuid, 0
  ),
  (
    current_setting('test.loner')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'A root Task', 'todo', 1,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.stranger')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Not a Subtask of the Parent', 'todo', 2,
    current_setting('test.owner')::uuid, 'task', null, null
  );

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type, parent_id
)
values (
  current_setting('test.child')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.board')::uuid,
  'Child', 'in_progress', 0,
  current_setting('test.owner')::uuid, 'task',
  current_setting('test.parent')::uuid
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

create or replace function pg_temp.move_tree_sql(
  p_task text,
  p_status text,
  p_subtasks jsonb,
  p_sprint text
)
returns text
language sql
as $$
  select format(
    'select public.move_task_tree_to_board(%L::uuid, %L::uuid, %L, %L::jsonb, %L::uuid)',
    p_task,
    current_setting('test.target_board'),
    p_status,
    p_subtasks,
    p_sprint
  );
$$;

-- ---------------------------------------------------------------------------
-- Refused calls (the whole call fails)
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.owner')::uuid);

select throws_ok(
  pg_temp.move_tree_sql(
    current_setting('test.parent'),
    'backlog',
    jsonb_build_array(jsonb_build_object('id', current_setting('test.child'), 'status', 'backlog')),
    current_setting('test.closed_sprint')
  ),
  '23514',
  'Target sprint must be a draft or active sprint on the destination board',
  'A Sprint that is no longer Draft / Active refuses the move'
);

select throws_ok(
  pg_temp.move_tree_sql(
    current_setting('test.parent'),
    'backlog',
    jsonb_build_array(jsonb_build_object('id', current_setting('test.child'), 'status', 'in_progress')),
    null
  ),
  'P0001',
  'Target column is not on the destination board',
  'A Subtask column missing on the target Board refuses the move (after the Parent moved)'
);

select throws_ok(
  pg_temp.move_tree_sql(
    current_setting('test.parent'),
    'backlog',
    jsonb_build_array(jsonb_build_object('id', current_setting('test.stranger'), 'status', 'backlog')),
    null
  ),
  'P0001',
  'Task is not a Subtask of this Task',
  'Only Subtasks of the Task can move with it'
);

select throws_ok(
  pg_temp.move_tree_sql(
    current_setting('test.parent'),
    'backlog',
    jsonb_build_array(
      jsonb_build_object('id', current_setting('test.child'), 'status', 'backlog'),
      jsonb_build_object('id', current_setting('test.child'), 'status', 'doing')
    ),
    null
  ),
  'P0001',
  'A Task is listed more than once',
  'A Subtask listed twice refuses the move'
);

select throws_ok(
  pg_temp.move_tree_sql(
    current_setting('test.parent'),
    'shipped',
    jsonb_build_array(jsonb_build_object('id', current_setting('test.child'), 'status', 'backlog')),
    null
  ),
  'P0001',
  'A Parent Task cannot enter Done while Subtasks are not Done',
  'The Done gate refuses a Parent Task entering Done before its Subtasks'
);

select throws_ok(
  format(
    'select public.move_task_tree_to_board(%L::uuid, %L::uuid, %L, %L::jsonb, null)',
    current_setting('test.loner'),
    'd6999999-9999-9999-9999-999999999999',
    'todo',
    '[]'
  ),
  'P0002',
  'Target board not found',
  'A Board outside the Task''s Project refuses the move'
);

select pg_temp.as_user(current_setting('test.viewer')::uuid);

select throws_ok(
  pg_temp.move_tree_sql(current_setting('test.loner'), 'backlog', '[]'::jsonb, null),
  '42501',
  'Only Contributor+ can move Tasks to another Board',
  'A Viewer cannot move a Task to another Board'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  pg_temp.move_tree_sql(current_setting('test.loner'), 'backlog', '[]'::jsonb, current_setting('test.draft_sprint')),
  '42501',
  'Only managers can change sprint membership',
  'Choosing a Sprint on the target Board stays Manager+'
);

-- ---------------------------------------------------------------------------
-- Contributor: Board move without a Sprint
-- ---------------------------------------------------------------------------

select lives_ok(
  pg_temp.move_tree_sql(current_setting('test.loner'), 'doing', '[]'::jsonb, null),
  'A Contributor moves a Task to another Board'
);

select results_eq(
  format(
    'select t.board_id, t.status, t.position from public.tasks as t where t.id = %L::uuid',
    current_setting('test.loner')
  ),
  format(
    'values (%L::uuid, %L::text, 1)',
    current_setting('test.target_board'),
    'doing'
  ),
  'The moved Task lands at the end of its column on the target Board'
);

-- ---------------------------------------------------------------------------
-- Manager: Parent Task + Subtask into a Draft Sprint
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  pg_temp.move_tree_sql(
    current_setting('test.parent'),
    'doing',
    jsonb_build_array(jsonb_build_object('id', current_setting('test.child'), 'status', 'backlog')),
    current_setting('test.draft_sprint')
  ),
  'A Manager moves a Parent Task with its Subtask into a Sprint on the target Board'
);

select results_eq(
  format(
    'select t.board_id, t.status from public.tasks as t where t.id = %L::uuid',
    current_setting('test.parent')
  ),
  format('values (%L::uuid, %L::text)', current_setting('test.target_board'), 'doing'),
  'The Parent Task is on the target Board in its column'
);

select results_eq(
  format(
    'select t.board_id, t.status from public.tasks as t where t.id = %L::uuid',
    current_setting('test.child')
  ),
  format('values (%L::uuid, %L::text)', current_setting('test.target_board'), 'backlog'),
  'The Subtask is on the target Board in its own remapped column'
);

select results_eq(
  format(
    $$select t.id, t.sprint_position
      from public.tasks as t
      where t.sprint_id = %L::uuid
      order by t.sprint_position$$,
    current_setting('test.draft_sprint')
  ),
  format(
    'values (%L::uuid, 0), (%L::uuid, 1), (%L::uuid, 2)',
    current_setting('test.sprint_member'),
    current_setting('test.parent'),
    current_setting('test.child')
  ),
  'The moved Tasks join the Sprint after its members, Parent first'
);

select is(
  (
    select t.position
    from public.tasks as t
    where t.id = current_setting('test.parent')::uuid
  ),
  2,
  'The Parent Task goes after the Tasks already in the target column'
);

select is(
  (
    select count(*)::integer
    from public.tasks as t
    where t.board_id = current_setting('test.board')::uuid
      and t.id in (current_setting('test.parent')::uuid, current_setting('test.child')::uuid)
  ),
  0,
  'Nothing of the tree is left on the source Board'
);

select * from finish();
rollback;
