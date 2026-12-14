-- #421: a Contributor can add a Subtask to a Parent Task that is in a Sprint.
-- The Subtask follows the Parent's Sprint; every other Sprint change stays Manager+.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

select set_config('test.owner', 'e1111111-1111-1111-1111-111111111111', true);
select set_config('test.contributor', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('test.team', 'e4444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'e5555555-5555-5555-5555-555555555555', true);
select set_config('test.parent_active', 'e6666666-6666-6666-6666-666666666661', true);
select set_config('test.parent_draft', 'e6666666-6666-6666-6666-666666666662', true);
select set_config('test.root', 'e6666666-6666-6666-6666-666666666663', true);
select set_config('test.root_other_board', 'e6666666-6666-6666-6666-666666666664', true);
select set_config('test.board2', 'e8888888-8888-8888-8888-888888888881', true);
select set_config('test.sprint_active', 'e7777777-7777-7777-7777-777777777771', true);
select set_config('test.sprint_draft', 'e7777777-7777-7777-7777-777777777772', true);
select set_config('test.sprint_other', 'e7777777-7777-7777-7777-777777777773', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('test.owner')::uuid,
    'authenticated', 'authenticated',
    'sprint-subtask-owner@test.com',
    crypt('x', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now()
  ),
  (
    current_setting('test.contributor')::uuid,
    'authenticated', 'authenticated',
    'sprint-subtask-contributor@test.com',
    crypt('x', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now()
  )
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'sprint-subtask-owner'),
  (current_setting('test.contributor')::uuid, 'sprint-subtask-contributor')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Sprint Subtask Team'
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
  'Sprint Subtask Fixture',
  'sprint-subtask-fixture'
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

insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.board2')::uuid,
  current_setting('test.project')::uuid,
  'Second Board',
  1
);

insert into public.board_columns (id, board_id, project_id, name, position)
values (
  'todo',
  current_setting('test.board2')::uuid,
  current_setting('test.project')::uuid,
  'To Do',
  0
);

insert into public.sprints (id, board_id, project_id, name, state, starts_on, ends_on)
values
  (
    current_setting('test.sprint_active')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Active Sprint', 'active', current_date, current_date + 14
  ),
  (
    current_setting('test.sprint_draft')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Draft Sprint', 'draft', null, null
  ),
  (
    current_setting('test.sprint_other')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Other Sprint', 'draft', null, null
  );

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type,
  sprint_id, sprint_position
)
values
  (
    current_setting('test.parent_active')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Parent in Active Sprint', 'todo', 0,
    current_setting('test.owner')::uuid, 'task',
    current_setting('test.sprint_active')::uuid, 0
  ),
  (
    current_setting('test.parent_draft')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Parent in Draft Sprint', 'todo', 1,
    current_setting('test.owner')::uuid, 'task',
    current_setting('test.sprint_draft')::uuid, 0
  ),
  (
    current_setting('test.root')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Root Task in Backlog', 'todo', 2,
    current_setting('test.owner')::uuid, 'task',
    null, null
  ),
  (
    current_setting('test.root_other_board')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board2')::uuid,
    'Root Task on another Board', 'todo', 0,
    current_setting('test.owner')::uuid, 'task',
    null, null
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

-- create_subtask under a Parent in the Active Sprint
select lives_ok(
  format(
    'select public.create_subtask(%L::uuid, %L)',
    current_setting('test.parent_active'),
    'Child of active'
  ),
  'Contributor can add a Subtask to a Parent in the Active Sprint'
);

select is(
  (select t.sprint_id from public.tasks as t where t.title = 'Child of active'),
  current_setting('test.sprint_active')::uuid,
  'The Subtask joins the Parent''s Active Sprint'
);

select is(
  (
    select count(*)::integer
    from public.sprint_events as e
    join public.tasks as t on t.id = e.task_id
    where t.title = 'Child of active'
      and e.event_type = 'task_added'
      and e.sprint_id = current_setting('test.sprint_active')::uuid
      and e.actor_id = current_setting('test.contributor')::uuid
  ),
  1,
  'Joining the Active Sprint is recorded as a scope change by the Contributor'
);

-- create_subtask under a Parent in a Draft Sprint
select lives_ok(
  format(
    'select public.create_subtask(%L::uuid, %L)',
    current_setting('test.parent_draft'),
    'Child of draft'
  ),
  'Contributor can add a Subtask to a Parent in a Draft Sprint'
);

select is(
  (select t.sprint_id from public.tasks as t where t.title = 'Child of draft'),
  current_setting('test.sprint_draft')::uuid,
  'The Subtask joins the Parent''s Draft Sprint'
);

-- set_task_parent: a Backlog root Task linked under a Parent in the Active Sprint
select lives_ok(
  format(
    'select public.set_task_parent(%L::uuid, %L::uuid)',
    current_setting('test.root'),
    current_setting('test.parent_active')
  ),
  'Contributor can link a Task as a Subtask of a Parent in the Active Sprint'
);

select is(
  (select t.sprint_id from public.tasks as t where t.id = current_setting('test.root')::uuid),
  current_setting('test.sprint_active')::uuid,
  'The linked Subtask joins the Parent''s Sprint'
);

-- set_task_parent: a Task from another Board moves onto the Parent's Board and Sprint
select lives_ok(
  format(
    'select public.set_task_parent(%L::uuid, %L::uuid)',
    current_setting('test.root_other_board'),
    current_setting('test.parent_active')
  ),
  'Contributor can link a Task from another Board under a Parent in a Sprint'
);

select is(
  (
    select t.sprint_id
    from public.tasks as t
    where t.id = current_setting('test.root_other_board')::uuid
      and t.board_id = current_setting('test.board')::uuid
  ),
  current_setting('test.sprint_active')::uuid,
  'A Subtask linked from another Board joins the Parent''s Board and Sprint'
);

-- Any other Sprint the Contributor asks for is still refused
select throws_ok(
  format(
    'select public.create_subtask(%L::uuid, %L, null, %L::uuid)',
    current_setting('test.parent_active'),
    'Child into other sprint',
    current_setting('test.sprint_other')
  ),
  '42501',
  'Only Manager+ can change Sprint membership',
  'Contributor cannot put a new Subtask into a Sprint other than the Parent''s'
);

select throws_ok(
  format(
    $$insert into public.tasks (project_id, board_id, parent_id, title, status, position, task_type, sprint_id)
      values (%L::uuid, %L::uuid, %L::uuid, 'Direct insert', 'todo', 9, 'task', %L::uuid)$$,
    current_setting('test.project'),
    current_setting('test.board'),
    current_setting('test.parent_active'),
    current_setting('test.sprint_other')
  ),
  '42501',
  'Only Manager+ can change Sprint membership',
  'Contributor cannot insert a Subtask into a Sprint other than the Parent''s'
);

select throws_ok(
  format(
    'update public.tasks set sprint_id = %L::uuid where title = %L',
    current_setting('test.sprint_other'),
    'Child of active'
  ),
  '42501',
  'Only Manager+ can change Sprint membership',
  'Contributor cannot move a Subtask to another Sprint'
);

select throws_ok(
  format(
    'update public.tasks set sprint_id = null, sprint_position = null where title = %L',
    'Child of active'
  ),
  '42501',
  'Only Manager+ can change Sprint membership',
  'Contributor cannot take a Subtask out of the Parent''s Sprint'
);

select throws_ok(
  format(
    'update public.tasks set sprint_position = 42 where title = %L',
    'Child of active'
  ),
  '42501',
  'Only Manager+ can change Sprint membership',
  'Contributor cannot reorder a Subtask inside the Sprint'
);

-- Owner/Manager behavior is unchanged
select pg_temp.as_user(current_setting('test.owner')::uuid);
select lives_ok(
  format(
    'select public.create_subtask(%L::uuid, %L, null, %L::uuid)',
    current_setting('test.parent_active'),
    'Manager child into other sprint',
    current_setting('test.sprint_other')
  ),
  'Manager can still put a new Subtask into any open Sprint'
);

select * from finish();
rollback;
