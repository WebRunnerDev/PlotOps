-- TASK-227: a guard that reads other rows and then allows a write first locks
-- the Project row, so two such writes run one after another
-- (20261228130000_guards_lock_before_they_check.sql).
-- The races need two sessions; they are reproduced by hand in the PR. Here: the
-- lock is taken (seen through pgrowlocks) by each write that needs it, and not
-- by a write that leaves the checked columns alone. One Project per case: a lock
-- stays until the end of the transaction. The lock of the Team caps is in
-- membership_and_project_caps_test.sql.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists pgrowlocks with schema extensions;

select plan(19);

select set_config('test.owner', 'c2271111-0000-0000-0000-000000000001', true);
select set_config('test.contributor', 'c2271111-0000-0000-0000-000000000002', true);
select set_config('test.team', 'c2272222-0000-0000-0000-000000000001', true);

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
    (current_setting('test.owner')::uuid, 'guard-lock-owner@test.com'),
    (current_setting('test.contributor')::uuid, 'guard-lock-contributor@test.com')
) as u(id, email);

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'guard-lock-owner'),
  (current_setting('test.contributor')::uuid, 'guard-lock-contributor')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Guard Lock Team');

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.contributor')::uuid,
  'contributor'
);

-- A Project per case, named by its slug, each with two root Tasks.
insert into public.projects (team_id, name, slug)
select current_setting('test.team')::uuid, slug, slug
from unnest(array[
  'link-subtask', 'new-subtask', 'detach-subtask', 'blocks', 'relates-to', 'save-subtask',
  'delete-account', 'delete-board', 'board-first'
]) as slug;

insert into public.tasks (project_id, board_id, title, status, position, author_id, task_type)
select b.project_id, b.id, title, 'todo', 0, current_setting('test.owner')::uuid, 'task'
from public.boards as b
inner join public.projects as p on p.id = b.project_id
cross join unnest(array['first', 'second']) as title
where p.team_id = current_setting('test.team')::uuid
  and p.slug <> 'delete-board';

create or replace function pg_temp.project_id(p_slug text)
returns uuid
language sql
as $$
  select p.id
  from public.projects as p
  where p.team_id = current_setting('test.team')::uuid
    and p.slug = p_slug;
$$;

create or replace function pg_temp.task_id(p_slug text, p_title text)
returns uuid
language sql
as $$
  select t.id
  from public.tasks as t
  where t.project_id = pg_temp.project_id(p_slug)
    and t.title = p_title;
$$;

-- Whether this transaction holds the guards' lock on the Project row.
create or replace function pg_temp.project_is_locked(p_slug text)
returns boolean
language sql
as $$
  select exists (
    select 1
    from extensions.pgrowlocks('public.projects') as l
    where l.locked_row = (
        select p.ctid from public.projects as p where p.id = pg_temp.project_id(p_slug)
      )
      and 'For No Key Update' = any (l.modes)
  );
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

-- In these two Projects 'second' is a Subtask of 'first', linked with triggers
-- off so that the fixture itself takes no lock.
set local session_replication_role = replica;
update public.tasks
set parent_id = pg_temp.task_id('detach-subtask', 'first')
where id = pg_temp.task_id('detach-subtask', 'second');
update public.tasks
set parent_id = pg_temp.task_id('save-subtask', 'first')
where id = pg_temp.task_id('save-subtask', 'second');
set local session_replication_role = origin;

insert into public.boards (project_id, name, position)
values (pg_temp.project_id('delete-board'), 'Second', 1);
insert into public.board_columns (id, board_id, project_id, name, position)
select 'todo', b.id, b.project_id, 'To Do', 0
from public.boards as b
where b.project_id = pg_temp.project_id('delete-board')
  and b.name = 'Second';

select is(
  (
    select count(*)::integer
    from public.projects as p
    where p.team_id = current_setting('test.team')::uuid
      and pg_temp.project_is_locked(p.slug)
  ),
  0,
  'fixture: no Project is locked before the writes'
);

-- A Contributor makes the writes: the Role has no UPDATE right on projects,
-- and the lock must not depend on it.
select pg_temp.as_user(current_setting('test.contributor')::uuid);

select lives_ok(
  format(
    'select public.set_task_parent(%L, %L)',
    pg_temp.task_id('link-subtask', 'first'),
    pg_temp.task_id('link-subtask', 'second')
  ),
  'a Contributor can make a Task a Subtask'
);
select lives_ok(
  format('select public.create_subtask(%L, %L)', pg_temp.task_id('new-subtask', 'first'), 'Child'),
  'a Contributor can create a Subtask'
);
select lives_ok(
  format(
    'select public.create_task_link(%L, %L, %L)',
    pg_temp.task_id('blocks', 'first'), pg_temp.task_id('blocks', 'second'), 'blocks'
  ),
  'a Contributor can add a blocks link'
);
select lives_ok(
  format(
    'select public.create_task_link(%L, %L, %L)',
    pg_temp.task_id('relates-to', 'first'), pg_temp.task_id('relates-to', 'second'), 'relates_to'
  ),
  'a Contributor can add a relates_to link'
);
select lives_ok(
  format(
    'update public.tasks set title = %L, parent_id = %L where id = %L',
    'renamed', pg_temp.task_id('save-subtask', 'first'), pg_temp.task_id('save-subtask', 'second')
  ),
  'a Contributor can save a Subtask with its own Parent'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format('select public.clear_task_parent(%L)', pg_temp.task_id('detach-subtask', 'second')),
  'the Owner can turn a Subtask into a root Task'
);
select lives_ok(
  format(
    'delete from public.boards where project_id = %L and name = %L',
    pg_temp.project_id('delete-board'), 'Second'
  ),
  'the Owner can delete a Board that is not the last'
);

set local role postgres;

select ok(pg_temp.project_is_locked('link-subtask'), 'setting a Parent Task locks the Project');
select ok(pg_temp.project_is_locked('new-subtask'), 'creating a Subtask locks the Project');
select ok(pg_temp.project_is_locked('blocks'), 'adding a blocks link locks the Project');
select ok(pg_temp.project_is_locked('delete-board'), 'deleting a Board locks the Project');
select ok(not pg_temp.project_is_locked('relates-to'), 'a relates_to link does not lock the Project');
select ok(not pg_temp.project_is_locked('save-subtask'), 'saving an unchanged Parent does not lock the Project');
select ok(not pg_temp.project_is_locked('detach-subtask'), 'clearing a Parent does not lock the Project');

-- Deleting an account clears task_links.created_by, which fires the link guard
-- on every blocks link that person made.
set local session_replication_role = replica;
insert into public.task_links (project_id, source_task_id, target_task_id, kind, created_by)
values (
  pg_temp.project_id('delete-account'),
  pg_temp.task_id('delete-account', 'first'),
  pg_temp.task_id('delete-account', 'second'),
  'blocks',
  current_setting('test.contributor')::uuid
);
set local session_replication_role = origin;
delete from auth.users where id = current_setting('test.contributor')::uuid;

select ok(
  not pg_temp.project_is_locked('delete-account'),
  'deleting the account that made a blocks link does not lock the Project'
);

-- A new Subtask locks its Board before the Project, as deleting that Board does;
-- the other way round the two deadlock. The foreign key locks the Board as well,
-- only later, so the state is read at the moment the Project lock is asked for:
-- the helper is replaced until the rollback. Last in the file for that reason.
-- The Board and its column are added with triggers off: a foreign key check of
-- the fixture would lock the Board already.
select set_config('test.locked_first_board', 'c2274444-0000-0000-0000-000000000001', true);

set local session_replication_role = replica;
insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.locked_first_board')::uuid,
  pg_temp.project_id('board-first'),
  'Locked first', 1
);
insert into public.board_columns (id, board_id, project_id, name, position)
values (
  'todo', current_setting('test.locked_first_board')::uuid,
  pg_temp.project_id('board-first'), 'To Do', 0
);
set local session_replication_role = origin;

create or replace function pg_temp.locked_first_board_is_locked()
returns boolean
language sql
as $$
  select exists (
    select 1
    from extensions.pgrowlocks('public.boards') as l
    where l.locked_row = (
      select b.ctid
      from public.boards as b
      where b.id = current_setting('test.locked_first_board')::uuid
    )
  );
$$;

create or replace function public.lock_project_for_guard(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config(
    'test.board_locked_before_project',
    pg_temp.locked_first_board_is_locked()::text,
    true
  );
end;
$$;

select ok(not pg_temp.locked_first_board_is_locked(), 'fixture: the Board is not locked before the write');

select pg_temp.as_user(current_setting('test.owner')::uuid);
select lives_ok(
  format(
    'insert into public.tasks (project_id, board_id, parent_id, title, status, position, author_id, task_type)
     values (%L, %L, %L, %L, %L, 0, %L, %L)',
    pg_temp.project_id('board-first'), current_setting('test.locked_first_board'),
    pg_temp.task_id('board-first', 'first'), 'Child', 'todo', current_setting('test.owner'), 'task'
  ),
  'the Owner can create a Subtask on another Board than its Parent'
);
set local role postgres;

select is(
  current_setting('test.board_locked_before_project', true),
  'true',
  'creating a Subtask locks its Board before the Project'
);

select * from finish();
rollback;
