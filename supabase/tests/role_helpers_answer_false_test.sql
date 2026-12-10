-- TASK-182: the Role helpers answer false, not NULL, for a user outside the
-- Team, so `if not helper(...) then raise` refuses them everywhere. Calls
-- without a user (service_role, postgres) pass the guard triggers on `tasks`
-- explicitly, not by way of NULL.
begin;
create extension if not exists pgtap with schema extensions;

select plan(33);

select set_config('test.owner', 'c1821111-1111-1111-1111-111111111111', true);
select set_config('test.outsider', 'c1822222-2222-2222-2222-222222222222', true);
select set_config('test.team', 'c1823333-3333-3333-3333-333333333333', true);
select set_config('test.project', 'c1824444-4444-4444-4444-444444444444', true);
select set_config('test.sprint', 'c1825555-5555-5555-5555-555555555555', true);
select set_config('test.sprint_next', 'c1825555-5555-5555-5555-555555555556', true);
select set_config('test.parent', 'c1826666-6666-6666-6666-666666666661', true);
select set_config('test.subtask', 'c1826666-6666-6666-6666-666666666662', true);
select set_config('test.to_archive', 'c1826666-6666-6666-6666-666666666663', true);
select set_config('test.in_sprint', 'c1826666-6666-6666-6666-666666666664', true);
select set_config('test.to_epic', 'c1826666-6666-6666-6666-666666666665', true);
select set_config('test.by_postgres', 'c1826666-6666-6666-6666-666666666666', true);
select set_config('test.no_user_jwt', 'c1826666-6666-6666-6666-666666666667', true);
select set_config('test.by_owner', 'c1826666-6666-6666-6666-666666666668', true);
select set_config('test.by_contributor', 'c1826666-6666-6666-6666-666666666669', true);
select set_config('test.in_sprint_pg', 'c1826666-6666-6666-6666-66666666666a', true);
select set_config('test.subtask_pg', 'c1826666-6666-6666-6666-66666666666b', true);
select set_config('test.contributor', 'c1827777-7777-7777-7777-777777777777', true);

set local role postgres;

-- No migration grants service_role these tables, nor the Role helpers and
-- guard helpers the invoker triggers on tasks call (execute is revoked from
-- public and granted to authenticated only), and a fresh stack has no default
-- grants (config.toml auto_expose_new_tables); rollback undoes these.
-- Postgres checks execute on every function in a guard expression, even one
-- that `not is_trusted_system_call() and ...` never reaches.
grant select, insert, update on public.tasks to service_role;
grant select on public.sprints, public.boards, public.board_columns to service_role;
grant execute on function
  public.is_parent_task_sprint(uuid, uuid),
  public.assert_parent_task_may_archive(uuid),
  public.can_manage_board(uuid),
  public.can_create_tasks(uuid),
  public.can_delete_tasks(uuid)
to service_role;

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
    (current_setting('test.owner')::uuid, 'task182-owner@test.com'),
    (current_setting('test.outsider')::uuid, 'task182-outsider@test.com'),
    (current_setting('test.contributor')::uuid, 'task182-contributor@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'task182-owner'),
  (current_setting('test.outsider')::uuid, 'task182-outsider'),
  (current_setting('test.contributor')::uuid, 'task182-contributor')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'TASK-182 Team'
);

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.contributor')::uuid,
  'contributor'
)
on conflict do nothing;

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'TASK-182 Fixture',
  'task182-fixture'
);

select set_config(
  'test.board',
  (select b.id::text from public.boards as b where b.project_id = current_setting('test.project')::uuid limit 1),
  true
);

insert into public.sprints (id, board_id, project_id, name, state)
values
  (current_setting('test.sprint')::uuid, current_setting('test.board')::uuid,
   current_setting('test.project')::uuid, 'TASK-182 Sprint', 'draft'),
  (current_setting('test.sprint_next')::uuid, current_setting('test.board')::uuid,
   current_setting('test.project')::uuid, 'TASK-182 next Sprint', 'draft');

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select t.id, current_setting('test.project')::uuid, current_setting('test.board')::uuid,
  t.title, 'todo', t.position, current_setting('test.owner')::uuid, 'task'
from (
  values
    (current_setting('test.parent')::uuid, 'Parent', 0),
    (current_setting('test.to_archive')::uuid, 'To archive', 1),
    (current_setting('test.to_epic')::uuid, 'To Epic', 2),
    (current_setting('test.by_postgres')::uuid, 'Archived by postgres', 3),
    (current_setting('test.no_user_jwt')::uuid, 'Archive refused without a user', 4),
    (current_setting('test.by_owner')::uuid, 'Archived by the Owner', 7),
    (current_setting('test.by_contributor')::uuid, 'Archive refused to a Contributor', 8)
) as t (id, title, position);

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type, parent_id)
values (
  current_setting('test.subtask')::uuid, current_setting('test.project')::uuid,
  current_setting('test.board')::uuid, 'Subtask', 'todo', 5,
  current_setting('test.owner')::uuid, 'task', current_setting('test.parent')::uuid
), (
  current_setting('test.subtask_pg')::uuid, current_setting('test.project')::uuid,
  current_setting('test.board')::uuid, 'Subtask cleared by postgres', 'todo', 9,
  current_setting('test.owner')::uuid, 'task', current_setting('test.parent')::uuid
);

-- A call without a user: the Edge Functions' service_role client.
-- PL/pgSQL checks execute on a trigger's guard expression once per
-- transaction, so after the setup and the user calls above it would not check
-- service_role at all. A request runs in its own transaction: discarding the
-- cached plans checks service_role the same way.
create or replace function pg_temp.as_service_role()
returns void
language plpgsql
as $$
begin
  discard plans;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
end;
$$;

-- A call without a user and without a JWT: migrations, cron, psql.
create or replace function pg_temp.as_postgres()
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
-- A user outside the Team gets false from every Role helper
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select is(
  public.has_team_role(
    current_setting('test.team')::uuid,
    array['admin', 'manager', 'contributor', 'viewer']::public.project_member_role[]
  ),
  false,
  'has_team_role is false for a user outside the Team'
);

select is(
  public.can_manage_team_members(current_setting('test.team')::uuid),
  false,
  'can_manage_team_members is false for a user outside the Team'
);

select is(
  public.can_create_project(current_setting('test.team')::uuid),
  false,
  'can_create_project is false for a user outside the Team'
);

select is(
  public.has_project_role(
    current_setting('test.project')::uuid,
    array['viewer']::public.project_member_role[]
  ),
  false,
  'has_project_role is false for a user outside the Team'
);

select is(
  public.can_create_tasks(current_setting('test.project')::uuid),
  false,
  'can_create_tasks is false for a user outside the Team'
);

select is(
  public.can_edit_tasks(current_setting('test.project')::uuid),
  false,
  'can_edit_tasks is false for a user outside the Team'
);

select is(
  public.can_delete_tasks(current_setting('test.project')::uuid),
  false,
  'can_delete_tasks is false for a user outside the Team'
);

select is(
  public.can_manage_board(current_setting('test.project')::uuid),
  false,
  'can_manage_board is false for a user outside the Team'
);

select is(
  public.can_manage_members(current_setting('test.project')::uuid),
  false,
  'can_manage_members is false for a user outside the Team'
);

select is(
  public.can_manage_project_settings(current_setting('test.project')::uuid),
  false,
  'can_manage_project_settings is false for a user outside the Team'
);

select is(
  public.can_manage_task_watcher(
    current_setting('test.project')::uuid,
    current_setting('test.owner')::uuid
  ),
  false,
  'can_manage_task_watcher is false for a user outside the Team'
);

select is(
  public.can_edit_tasks('c182ffff-ffff-ffff-ffff-ffffffffffff'::uuid),
  false,
  'can_edit_tasks is false for a Project that does not exist'
);

-- The Role check itself refuses now; before, `if not NULL` passed and only a
-- later lookup under RLS stopped the call.
select throws_ok(
  format(
    $$select public.create_board_with_columns(%L::uuid, 'Outsider Board', null, false)$$,
    current_setting('test.project')
  ),
  '42501',
  'Only Manager+ can create Boards',
  'A user outside the Team is refused at the Role check of a security invoker RPC'
);

-- A Manager+ still passes the same guards.
select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format('update public.tasks set archived_at = now() where id = %L::uuid', current_setting('test.by_owner')),
  'The Owner can still archive a Task'
);

-- A Contributor may update Tasks (can_edit_tasks) but not archive them.
select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  format('update public.tasks set archived_at = now() where id = %L::uuid', current_setting('test.by_contributor')),
  '42501',
  'Only Manager+ can archive Tasks',
  'A Contributor cannot archive a Task'
);

-- ---------------------------------------------------------------------------
-- A call without a user passes the guard triggers on tasks
-- ---------------------------------------------------------------------------

select pg_temp.as_service_role();

select lives_ok(
  format(
    $$insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type, sprint_id, sprint_position)
      values (%L::uuid, %L::uuid, %L::uuid, 'Created in a Sprint', 'todo', 6, %L::uuid, 'task', %L::uuid, 0)$$,
    current_setting('test.in_sprint'), current_setting('test.project'),
    current_setting('test.board'), current_setting('test.owner'), current_setting('test.sprint')
  ),
  'service_role can insert a Task straight into a Sprint'
);

select lives_ok(
  format(
    'update public.tasks set sprint_id = %L::uuid, sprint_position = 0 where id = %L::uuid',
    current_setting('test.sprint_next'), current_setting('test.in_sprint')
  ),
  'service_role can move a Task to another Sprint'
);

select lives_ok(
  format('update public.tasks set estimate = 5 where id = %L::uuid', current_setting('test.in_sprint')),
  'service_role can change a Task''s Estimate'
);

select lives_ok(
  format('update public.tasks set archived_at = now() where id = %L::uuid', current_setting('test.to_archive')),
  'service_role can archive a Task'
);

select lives_ok(
  format('update public.tasks set parent_id = null where id = %L::uuid', current_setting('test.subtask')),
  'service_role can turn a Subtask into a root Task'
);

select lives_ok(
  format($$update public.tasks set task_type = 'epic' where id = %L::uuid$$, current_setting('test.to_epic')),
  'service_role can convert a Task into an Epic'
);

-- Merge sync moves the Task it matched, even an archived one.
select lives_ok(
  format(
    $$update public.tasks
      set status = (
        select bc.id from public.board_columns as bc
        where bc.board_id = %L::uuid and bc.id <> 'todo'
        order by bc.position limit 1
      )
      where id = %L::uuid$$,
    current_setting('test.board'), current_setting('test.to_archive')
  ),
  'service_role can move an archived Task to another column'
);

select pg_temp.as_postgres();

select lives_ok(
  format('update public.tasks set archived_at = now() where id = %L::uuid', current_setting('test.by_postgres')),
  'postgres without a JWT can archive a Task'
);

select lives_ok(
  format(
    $$insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type, sprint_id, sprint_position)
      values (%L::uuid, %L::uuid, %L::uuid, 'Created in a Sprint by postgres', 'todo', 10, %L::uuid, 'task', %L::uuid, 1)$$,
    current_setting('test.in_sprint_pg'), current_setting('test.project'),
    current_setting('test.board'), current_setting('test.owner'), current_setting('test.sprint')
  ),
  'postgres without a JWT can insert a Task straight into a Sprint'
);

select lives_ok(
  format('update public.tasks set parent_id = null where id = %L::uuid', current_setting('test.subtask_pg')),
  'postgres without a JWT can turn a Subtask into a root Task'
);

select is(
  (
    select array_agg(t.id order by t.id)
    from public.tasks as t
    where t.id in (current_setting('test.to_archive')::uuid, current_setting('test.by_postgres')::uuid)
      and t.archived_at is not null
  ),
  array[current_setting('test.to_archive')::uuid, current_setting('test.by_postgres')::uuid]
    ::uuid[],
  'Both Tasks are archived'
);

select is(
  (
    select (t.parent_id, t.task_type)::text
    from public.tasks as t
    where t.id = current_setting('test.subtask')::uuid
  ),
  '(,task)',
  'The Subtask is a root Task now'
);

select is(
  (
    select array_agg((t.id, t.sprint_id, t.parent_id)::text order by t.id)
    from public.tasks as t
    where t.id in (current_setting('test.in_sprint_pg')::uuid, current_setting('test.subtask_pg')::uuid)
  ),
  array[
    format('(%s,%s,)', current_setting('test.in_sprint_pg'), current_setting('test.sprint')),
    format('(%s,,)', current_setting('test.subtask_pg'))
  ],
  'postgres put the Task in the Sprint and cleared the Subtask''s parent'
);

-- Restoring an archived Task: postgres without a JWT, then service_role.
select lives_ok(
  format('update public.tasks set archived_at = null where id = %L::uuid', current_setting('test.by_postgres')),
  'postgres without a JWT can restore an archived Task'
);

select pg_temp.as_service_role();

select lives_ok(
  format('update public.tasks set archived_at = null where id = %L::uuid', current_setting('test.to_archive')),
  'service_role can restore an archived Task'
);

select is(
  (
    select count(*)::int
    from public.tasks as t
    where t.id in (current_setting('test.to_archive')::uuid, current_setting('test.by_postgres')::uuid)
      and t.archived_at is null
      and t.archived_by is null
  ),
  2,
  'Both Tasks are restored'
);

select pg_temp.as_postgres();

-- ---------------------------------------------------------------------------
-- A call with no user under any other JWT role does not pass
-- ---------------------------------------------------------------------------

-- A security definer function runs as postgres; reached from the anon key
-- it carries the anon JWT and no user.
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

select throws_ok(
  format('update public.tasks set archived_at = now() where id = %L::uuid', current_setting('test.no_user_jwt')),
  '42501',
  'Only Manager+ can archive Tasks',
  'A call with the anon JWT and no user cannot archive a Task, even as postgres'
);

-- An authenticated JWT without a user (no `sub`) does not pass either.
select set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);

select throws_ok(
  format('update public.tasks set archived_at = now() where id = %L::uuid', current_setting('test.no_user_jwt')),
  '42501',
  'Only Manager+ can archive Tasks',
  'A call with the authenticated JWT and no user cannot archive a Task'
);

select pg_temp.as_postgres();

select * from finish();
rollback;
