-- BUG-345: a Subtask created without a type takes its Parent's Board
-- default_task_type, through create_subtask and through create_task with
-- parent_id, also when create_task is called with another Board.
begin;
create extension if not exists pgtap with schema extensions;

select plan(4);

select set_config('test.owner', 'f1111111-1111-1111-1111-111111111345', true);
select set_config('test.team', 'f4444444-4444-4444-4444-444444444345', true);
select set_config('test.project', 'f5555555-5555-5555-5555-555555555345', true);
select set_config('test.parent', 'f6666666-6666-6666-6666-666666666345', true);
select set_config('test.story_board', 'f8888888-8888-8888-8888-888888888345', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated',
  'subtask-type-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'subtask-type-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Subtask Type Team'
);

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Subtask Type Fixture',
  'subtask-type-fixture'
);

-- The project's own Board holds the Parent and defaults to Bug.
select set_config(
  'test.bug_board',
  (
    select b.id::text
    from public.boards as b
    where b.project_id = current_setting('test.project')::uuid
    limit 1
  ),
  true
);

update public.boards
set default_task_type = 'bug'
where id = current_setting('test.bug_board')::uuid;

-- Another Board in the project defaults to Story.
insert into public.boards (id, project_id, name, position, default_task_type)
values (
  current_setting('test.story_board')::uuid,
  current_setting('test.project')::uuid,
  'Story Board',
  1,
  'story'
);

insert into public.board_columns (id, board_id, project_id, name, position)
values (
  'todo',
  current_setting('test.story_board')::uuid,
  current_setting('test.project')::uuid,
  'To Do',
  0
);

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
values (
  current_setting('test.parent')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.bug_board')::uuid,
  'Parent on the Bug Board', 'todo', 0,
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

select pg_temp.as_user(current_setting('test.owner')::uuid);

select set_config(
  'test.untyped',
  public.create_subtask(
    current_setting('test.parent')::uuid,
    'Subtask without a type'
  )::text,
  true
);

select set_config(
  'test.typed',
  public.create_subtask(
    current_setting('test.parent')::uuid,
    'Subtask typed Story',
    'story'
  )::text,
  true
);

select set_config(
  'test.untyped_elsewhere',
  public.create_task(
    current_setting('test.story_board')::uuid,
    'Subtask asked for on another Board',
    jsonb_build_object('parent_id', current_setting('test.parent'))
  )::text,
  true
);

select set_config(
  'test.typed_elsewhere',
  public.create_task(
    current_setting('test.story_board')::uuid,
    'Subtask typed Task on another Board',
    jsonb_build_object(
      'parent_id', current_setting('test.parent'),
      'task_type', 'task'
    )
  )::text,
  true
);

select is(
  (select t.task_type::text from public.tasks as t
   where t.id = current_setting('test.untyped')::uuid),
  'bug',
  'create_subtask without a type gives the Parent''s Board default'
);

select is(
  (select t.task_type::text from public.tasks as t
   where t.id = current_setting('test.typed')::uuid),
  'story',
  'create_subtask with a type keeps that type'
);

select is(
  (select t.task_type::text from public.tasks as t
   where t.id = current_setting('test.untyped_elsewhere')::uuid),
  'bug',
  'create_task with parent_id on another Board and no type gives the Parent''s Board default'
);

select is(
  (select t.task_type::text from public.tasks as t
   where t.id = current_setting('test.typed_elsewhere')::uuid),
  'task',
  'create_task with parent_id on another Board and a type keeps that type'
);

select * from finish();
rollback;
