-- #442 DB-9: a Task that joins a Sprint holds a share lock on that Sprint, so
-- close_sprint / start_sprint / cancel_sprint (for update on the same row)
-- cannot change the Sprint's state until the Task's transaction ends.
-- The race itself needs two sessions; it is reproduced by hand in the PR. Here:
-- the lock is taken (seen through pgrowlocks), and a Closed Sprint is still refused.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists pgrowlocks with schema extensions;

select plan(8);

select set_config('test.owner', 'f1111111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'f4444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'f5555555-5555-5555-5555-555555555555', true);
select set_config('test.task_update', 'f6666666-6666-6666-6666-666666666661', true);
select set_config('test.task_closed', 'f6666666-6666-6666-6666-666666666662', true);
select set_config('test.task_insert', 'f6666666-6666-6666-6666-666666666663', true);
select set_config('test.sprint_update', 'f7777777-7777-7777-7777-777777777771', true);
select set_config('test.sprint_insert', 'f7777777-7777-7777-7777-777777777772', true);
select set_config('test.sprint_closed', 'f7777777-7777-7777-7777-777777777773', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated',
  'sprint-lock-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'sprint-lock-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Sprint Lock Team'
);

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Sprint Lock Fixture',
  'sprint-lock-fixture'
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

insert into public.sprints (id, board_id, project_id, name, state, closed_at)
values
  (
    current_setting('test.sprint_update')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Draft for update', 'draft', null
  ),
  (
    current_setting('test.sprint_insert')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Draft for insert', 'draft', null
  ),
  (
    current_setting('test.sprint_closed')::uuid,
    current_setting('test.board')::uuid,
    current_setting('test.project')::uuid,
    'Closed', 'closed', now()
  );

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
values
  (
    current_setting('test.task_update')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Joins by update', 'todo', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.task_closed')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Tries the Closed Sprint', 'todo', 1,
    current_setting('test.owner')::uuid, 'task'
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

-- Share lock modes held on a Sprint row by this transaction.
create or replace function pg_temp.sprint_lock_modes(p_sprint_id uuid)
returns text[]
language sql
as $$
  select coalesce(
    (
      select l.modes
      from extensions.pgrowlocks('public.sprints') as l
      where l.locked_row = (
        select s.ctid from public.sprints as s where s.id = p_sprint_id
      )
    ),
    '{}'::text[]
  );
$$;

select pg_temp.as_user(current_setting('test.owner')::uuid);

-- Update path (tasks_sprint_guard)
select lives_ok(
  format(
    'update public.tasks set sprint_id = %L::uuid, sprint_position = 0 where id = %L::uuid',
    current_setting('test.sprint_update'),
    current_setting('test.task_update')
  ),
  'A Manager can add a Task to a Draft Sprint'
);

set local role postgres;
select ok(
  'For Share' = any (pg_temp.sprint_lock_modes(current_setting('test.sprint_update')::uuid)),
  'Adding a Task to a Sprint share-locks the Sprint row until the transaction ends'
);

-- Insert path (tasks_sprint_insert_guard)
select pg_temp.as_user(current_setting('test.owner')::uuid);
select lives_ok(
  format(
    $$insert into public.tasks (id, project_id, board_id, title, status, position, task_type, sprint_id, sprint_position)
      values (%L::uuid, %L::uuid, %L::uuid, 'Created in a Sprint', 'todo', 2, 'task', %L::uuid, 0)$$,
    current_setting('test.task_insert'),
    current_setting('test.project'),
    current_setting('test.board'),
    current_setting('test.sprint_insert')
  ),
  'A Manager can create a Task in a Draft Sprint'
);

set local role postgres;
select ok(
  'For Share' = any (pg_temp.sprint_lock_modes(current_setting('test.sprint_insert')::uuid)),
  'Creating a Task in a Sprint share-locks the Sprint row until the transaction ends'
);

select is(
  pg_temp.sprint_lock_modes(current_setting('test.sprint_closed')::uuid),
  '{}'::text[],
  'A Sprint no Task joined stays unlocked'
);

-- A Closed Sprint is still refused
select pg_temp.as_user(current_setting('test.owner')::uuid);
select throws_ok(
  format(
    'update public.tasks set sprint_id = %L::uuid where id = %L::uuid',
    current_setting('test.sprint_closed'),
    current_setting('test.task_closed')
  ),
  '23514',
  'Tasks can only join draft or active sprints',
  'A Task cannot be moved into a Closed Sprint'
);

select throws_ok(
  format(
    $$insert into public.tasks (project_id, board_id, title, status, position, task_type, sprint_id)
      values (%L::uuid, %L::uuid, 'Created in a Closed Sprint', 'todo', 3, 'task', %L::uuid)$$,
    current_setting('test.project'),
    current_setting('test.board'),
    current_setting('test.sprint_closed')
  ),
  '23514',
  'Tasks can only join draft or active sprints',
  'A Task cannot be created in a Closed Sprint'
);

select is(
  (select t.sprint_id from public.tasks as t where t.id = current_setting('test.task_closed')::uuid),
  null::uuid,
  'The refused Task stays in the Backlog'
);

select * from finish();
rollback;
