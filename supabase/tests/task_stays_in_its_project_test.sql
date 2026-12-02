-- #442 DB-7, DB-12: a Task moves only between Boards of its own Project, and
-- its Comments and Activity always carry the Task's Project.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select set_config('test.owner', 'c4421111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'c4422222-2222-2222-2222-222222222222', true);
select set_config('test.project_1', 'c4423333-3333-3333-3333-333333333331', true);
select set_config('test.project_2', 'c4423333-3333-3333-3333-333333333332', true);
select set_config('test.board_1b', 'c4424444-4444-4444-4444-444444444444', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner-442@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'owner-442')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Team 442');

-- Both Projects are in one Team the owner manages.
insert into public.projects (id, team_id, name, slug)
values
  (current_setting('test.project_1')::uuid, current_setting('test.team')::uuid, 'P442 one', 'p442-one'),
  (current_setting('test.project_2')::uuid, current_setting('test.team')::uuid, 'P442 two', 'p442-two');

select set_config(
  'test.board_1',
  (select b.id::text from public.boards as b
   where b.project_id = current_setting('test.project_1')::uuid
   order by b.position limit 1),
  true
);
select set_config(
  'test.board_2',
  (select b.id::text from public.boards as b
   where b.project_id = current_setting('test.project_2')::uuid
   order by b.position limit 1),
  true
);

insert into public.boards (id, project_id, name, position)
values (current_setting('test.board_1b')::uuid, current_setting('test.project_1')::uuid, 'Second Board', 1);

insert into public.board_columns (id, board_id, project_id, name, position)
values ('todo', current_setting('test.board_1b')::uuid, current_setting('test.project_1')::uuid, 'To Do', 0);

create or replace function pg_temp.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.as_admin()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role postgres';
end;
$$;

select pg_temp.as_user(current_setting('test.owner')::uuid);

select set_config(
  'test.task',
  public.create_task(current_setting('test.board_1')::uuid, 'Stays home')::text,
  true
);

-- ---------------------------------------------------------------------------
-- DB-7: Board moves stay inside the Project
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.tasks set board_id = %L, status = 'todo' where id = %L$$,
    current_setting('test.board_2'), current_setting('test.task')
  ),
  '23514',
  'A Task can move only to a Board of its own Project',
  'a Task cannot move to a Board of another Project of the same Team'
);

select lives_ok(
  format(
    $$update public.tasks set board_id = %L, status = 'todo' where id = %L$$,
    current_setting('test.board_1b'), current_setting('test.task')
  ),
  'a Task still moves to another Board of its own Project'
);

select is(
  (select t.project_id::text from public.tasks as t where t.id = current_setting('test.task')::uuid),
  current_setting('test.project_1'),
  'the moved Task keeps its Project'
);

select pg_temp.as_admin();

select throws_ok(
  format(
    $$update public.tasks set board_id = %L, status = 'todo' where id = %L$$,
    current_setting('test.board_2'), current_setting('test.task')
  ),
  '23514',
  'A Task can move only to a Board of its own Project',
  'the rule also holds for postgres'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

-- ---------------------------------------------------------------------------
-- DB-12: Comment and Activity take the Task's Project
-- ---------------------------------------------------------------------------

insert into public.task_comments (task_id, project_id, author_id, body)
values (
  current_setting('test.task')::uuid,
  current_setting('test.project_2')::uuid,
  current_setting('test.owner')::uuid,
  '<p>sent with the wrong project</p>'
);

select is(
  (select c.project_id::text from public.task_comments as c
   where c.task_id = current_setting('test.task')::uuid),
  current_setting('test.project_1'),
  'a Comment takes the Task''s Project, not the one the client sent'
);

insert into public.activity_log (task_id, project_id, user_id, action)
values (
  current_setting('test.task')::uuid,
  current_setting('test.project_2')::uuid,
  current_setting('test.owner')::uuid,
  'test_442'
);

select is(
  (select a.project_id::text from public.activity_log as a
   where a.task_id = current_setting('test.task')::uuid and a.action = 'test_442'),
  current_setting('test.project_1'),
  'an Activity row takes the Task''s Project, not the one the client sent'
);

select pg_temp.as_admin();

select fk_ok(
  'public', 'task_comments', array['task_id', 'project_id'],
  'public', 'tasks', array['id', 'project_id'],
  'task_comments (task_id, project_id) references its Task'
);

select fk_ok(
  'public', 'activity_log', array['task_id', 'project_id'],
  'public', 'tasks', array['id', 'project_id'],
  'activity_log (task_id, project_id) references its Task'
);

select throws_ok(
  format(
    $$update public.activity_log set project_id = %L where action = 'test_442'$$,
    current_setting('test.project_2')
  ),
  '23503',
  null,
  'the composite FK rejects an Activity row pointing at another Project'
);

select * from finish();
rollback;
