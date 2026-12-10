-- #442 DB-5: linking a Task as a Subtask (set_task_parent) keeps what it can.
-- Status: kept on the same Board; from another Board it takes the Parent's
-- Board column with the same id and name, else the same name, else the same
-- id, else the first column.
-- Sprint: the Subtask joins the Parent's Draft / Active Sprint; with none, a
-- Task on the Parent's Board stays in its own Sprint and a Task from another
-- Board leaves its Sprint.
-- create_task (MCP) with parent_id creates the Subtask in the same RPC, so a
-- refused link fails the call instead of leaving a root Task behind.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

select set_config('test.owner', 'd5111111-1111-1111-1111-111111111111', true);
select set_config('test.contributor', 'd5222222-2222-2222-2222-222222222222', true);
select set_config('test.team', 'd5444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'd5555555-5555-5555-5555-555555555555', true);
select set_config('test.other_board', 'd5888888-8888-8888-8888-888888888881', true);
select set_config('test.parent', 'd5666666-6666-6666-6666-666666666661', true);
select set_config('test.same_board', 'd5666666-6666-6666-6666-666666666662', true);
select set_config('test.by_id', 'd5666666-6666-6666-6666-666666666663', true);
select set_config('test.by_name', 'd5666666-6666-6666-6666-666666666664', true);
select set_config('test.no_match', 'd5666666-6666-6666-6666-666666666665', true);
select set_config('test.in_sprint', 'd5666666-6666-6666-6666-666666666666', true);
select set_config('test.sprint', 'd5777777-7777-7777-7777-777777777771', true);
select set_config('test.other_sprint', 'd5777777-7777-7777-7777-777777777772', true);
select set_config('test.renamed_board', 'd5888888-8888-8888-8888-888888888882', true);
select set_config('test.renamed_parent', 'd5666666-6666-6666-6666-666666666667', true);
select set_config('test.to_renamed', 'd5666666-6666-6666-6666-666666666668', true);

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
    (current_setting('test.owner')::uuid, 'set-parent-owner@test.com'),
    (current_setting('test.contributor')::uuid, 'set-parent-contributor@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'set-parent-owner'),
  (current_setting('test.contributor')::uuid, 'set-parent-contributor')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Set Parent Team'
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
  'Set Parent Fixture',
  'set-parent-fixture'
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
  ('in_review', current_setting('test.other_board')::uuid, current_setting('test.project')::uuid, 'Review', 1),
  ('doing', current_setting('test.other_board')::uuid, current_setting('test.project')::uuid, 'In progress', 2),
  ('qa', current_setting('test.other_board')::uuid, current_setting('test.project')::uuid, 'QA', 3);

-- A Board whose in_progress column was renamed "Blocked", with a custom column
-- named "In Progress": the name wins over the id.
insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.renamed_board')::uuid,
  current_setting('test.project')::uuid,
  'Renamed Board',
  2
);

insert into public.board_columns (id, board_id, project_id, name, position)
values
  ('todo', current_setting('test.renamed_board')::uuid, current_setting('test.project')::uuid, 'To Do', 0),
  ('in_progress', current_setting('test.renamed_board')::uuid, current_setting('test.project')::uuid, 'Blocked', 1),
  ('col_x', current_setting('test.renamed_board')::uuid, current_setting('test.project')::uuid, 'In Progress', 2);

insert into public.sprints (id, board_id, project_id, name, state)
values
  (
    current_setting('test.sprint')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Draft Sprint', 'draft'
  ),
  (
    current_setting('test.other_sprint')::uuid,
    current_setting('test.other_board')::uuid,
    current_setting('test.project')::uuid,
    'Draft Sprint on the Second Board', 'draft'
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
    current_setting('test.same_board')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'In Progress on the Parent''s Board', 'in_progress', 0,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.by_id')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.other_board')::uuid,
    'In Review in a Sprint on another Board', 'in_review', 0,
    current_setting('test.owner')::uuid, 'task',
    current_setting('test.other_sprint')::uuid, 0
  ),
  (
    current_setting('test.by_name')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.other_board')::uuid,
    'In progress (other id) on another Board', 'doing', 0,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.no_match')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.other_board')::uuid,
    'In QA on another Board', 'qa', 0,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.in_sprint')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'In a Draft Sprint on the Parent''s Board', 'in_progress', 1,
    current_setting('test.owner')::uuid, 'task',
    current_setting('test.sprint')::uuid, 0
  ),
  (
    current_setting('test.renamed_parent')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.renamed_board')::uuid,
    'Parent on the Renamed Board', 'todo', 0,
    current_setting('test.owner')::uuid, 'task', null, null
  ),
  (
    current_setting('test.to_renamed')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'In Progress, linked under a Parent on the Renamed Board', 'in_progress', 2,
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

create or replace function pg_temp.status_of(p_id text)
returns text
language sql
as $$
  select t.status from public.tasks as t where t.id = p_id::uuid;
$$;

select pg_temp.as_user(current_setting('test.contributor')::uuid);

-- ---------------------------------------------------------------------------
-- Status
-- ---------------------------------------------------------------------------

select public.set_task_parent(current_setting('test.same_board')::uuid, current_setting('test.parent')::uuid);

select is(
  pg_temp.status_of(current_setting('test.same_board')),
  'in_progress',
  'A Task on the Parent''s Board keeps its status'
);

select is(
  (select t.position from public.tasks as t where t.id = current_setting('test.same_board')::uuid),
  0,
  'A Task on the Parent''s Board keeps its place in the column'
);

select public.set_task_parent(current_setting('test.by_id')::uuid, current_setting('test.parent')::uuid);

select is(
  pg_temp.status_of(current_setting('test.by_id')),
  'in_review',
  'A Task from another Board keeps its status when the Parent''s Board has that column'
);

select public.set_task_parent(current_setting('test.by_name')::uuid, current_setting('test.parent')::uuid);

select is(
  pg_temp.status_of(current_setting('test.by_name')),
  'in_progress',
  'A Task from another Board moves to the Parent''s column with the same name'
);

select public.set_task_parent(current_setting('test.to_renamed')::uuid, current_setting('test.renamed_parent')::uuid);

select is(
  pg_temp.status_of(current_setting('test.to_renamed')),
  'col_x',
  'The same column name wins over the same column id'
);

select public.set_task_parent(current_setting('test.no_match')::uuid, current_setting('test.parent')::uuid);

select is(
  pg_temp.status_of(current_setting('test.no_match')),
  'todo',
  'A Task whose column the Parent''s Board lacks goes to the first column'
);

select is(
  (
    select count(*)::integer
    from public.tasks as t
    where t.id in (
        current_setting('test.by_id')::uuid,
        current_setting('test.by_name')::uuid,
        current_setting('test.no_match')::uuid
      )
      and t.board_id = current_setting('test.board')::uuid
  ),
  3,
  'A Task from another Board moves onto the Parent''s Board'
);

select is(
  (select t.sprint_id from public.tasks as t where t.id = current_setting('test.by_id')::uuid),
  null::uuid,
  'A Task from another Board leaves its Sprint when the Parent has no open Sprint'
);

-- ---------------------------------------------------------------------------
-- Sprint
-- ---------------------------------------------------------------------------

select lives_ok(
  format(
    'select public.set_task_parent(%L::uuid, %L::uuid)',
    current_setting('test.in_sprint'),
    current_setting('test.parent')
  ),
  'A Contributor can link a Task in a Sprint under a Parent in the Backlog'
);

select is(
  (select t.sprint_id from public.tasks as t where t.id = current_setting('test.in_sprint')::uuid),
  current_setting('test.sprint')::uuid,
  'A Task on the Parent''s Board stays in its own Sprint when the Parent has none'
);

select is(
  pg_temp.status_of(current_setting('test.in_sprint')),
  'in_progress',
  'The linked Sprint member keeps its status'
);

-- ---------------------------------------------------------------------------
-- create_task with parent_id (as the Owner)
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.owner')::uuid);

select set_config(
  'test.created',
  public.create_task(
    current_setting('test.board')::uuid,
    'Created as a Subtask',
    jsonb_build_object('parent_id', current_setting('test.parent'), 'status', 'in_review')
  )::text,
  true
);

select is(
  (select t.parent_id from public.tasks as t where t.id = current_setting('test.created')::uuid),
  current_setting('test.parent')::uuid,
  'create_task with parent_id creates a Subtask of that Parent'
);

select is(
  pg_temp.status_of(current_setting('test.created')),
  'in_review',
  'create_task with parent_id keeps the requested status'
);

-- linked above, so it is now a Subtask
select set_config('test.a_subtask', current_setting('test.same_board'), true);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Under a Subtask', %L::jsonb)$$,
    current_setting('test.board'),
    jsonb_build_object('parent_id', current_setting('test.a_subtask'))
  ),
  'P0001',
  'A Subtask cannot have Subtasks',
  'create_task fails as a whole when the link is refused (parent_id is a Subtask)'
);

select * from finish();
rollback;
