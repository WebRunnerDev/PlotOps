-- TASK-305: a Board always has a column, also for a client that writes to
-- PostgREST directly instead of calling the RPCs
-- (20261228140000_board_keeps_a_column.sql).
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists pgrowlocks with schema extensions;

select plan(15);

select set_config('test.owner', 'c3051111-0000-0000-0000-000000000001', true);
select set_config('test.manager', 'c3051111-0000-0000-0000-000000000002', true);
select set_config('test.team', 'c3052222-0000-0000-0000-000000000001', true);
select set_config('test.project', 'c3053333-0000-0000-0000-000000000001', true);
select set_config('test.whole_project', 'c3053333-0000-0000-0000-000000000002', true);
select set_config('test.bare_board', 'c3054444-0000-0000-0000-000000000001', true);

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
    (current_setting('test.owner')::uuid, 'keeps-column-owner@test.com'),
    (current_setting('test.manager')::uuid, 'keeps-column-manager@test.com')
) as u(id, email);

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'keeps-column-owner'),
  (current_setting('test.manager')::uuid, 'keeps-column-manager')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Keeps Column Team');

insert into public.team_members (team_id, user_id, role)
values (current_setting('test.team')::uuid, current_setting('test.manager')::uuid, 'manager');

-- Each Project gets a Board with todo / in_progress / in_review / done.
insert into public.projects (id, team_id, name, slug)
values
  (
    current_setting('test.project')::uuid,
    current_setting('test.team')::uuid,
    'Keeps Column', 'keeps-column'
  ),
  (
    current_setting('test.whole_project')::uuid,
    current_setting('test.team')::uuid,
    'Deleted Whole', 'deleted-whole'
  );

select set_config(
  'test.board',
  (select b.id::text from public.boards as b where b.project_id = current_setting('test.project')::uuid),
  true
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

-- `set constraints … immediate` runs the check a commit would run.
select lives_ok(
  'set constraints public.boards_have_a_column immediate',
  'a new Project''s default Board has its columns by the end of the transaction'
);
set constraints public.boards_have_a_column deferred;

-- ---------------------------------------------------------------------------
-- Deleting columns directly
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);

select throws_ok(
  format('delete from public.board_columns where board_id = %L', current_setting('test.board')),
  'P0001',
  'Cannot delete the last column',
  'one DELETE of every column of a Board is refused'
);

select lives_ok(
  format(
    'delete from public.board_columns where board_id = %L and id <> %L',
    current_setting('test.board'), 'todo'
  ),
  'a Manager can delete columns directly while one remains'
);

set local role postgres;
select ok(
  (
    select 'For No Key Update' = any (l.modes)
    from extensions.pgrowlocks('public.boards') as l
    where l.locked_row = (
      select b.ctid from public.boards as b where b.id = current_setting('test.board')::uuid
    )
  ),
  'deleting a column locks its Board, so two deletes count one after another'
);
select pg_temp.as_user(current_setting('test.manager')::uuid);

select throws_ok(
  format(
    'delete from public.board_columns where board_id = %L and id = %L',
    current_setting('test.board'), 'todo'
  ),
  'P0001',
  'Cannot delete the last column',
  'a Manager cannot delete the last column directly'
);

select throws_ok(
  format('select public.delete_board_column(%L, %L)', current_setting('test.board'), 'todo'),
  'P0001',
  'Cannot delete the last column',
  'delete_board_column still refuses the last column'
);

-- ---------------------------------------------------------------------------
-- Creating Boards
-- ---------------------------------------------------------------------------

select set_config(
  'test.rpc_board',
  (
    select (public.create_board_with_columns(
      current_setting('test.project')::uuid, 'Through the RPC', null, false
    )).id::text
  ),
  true
);

select is(
  (
    select count(*)::integer
    from public.board_columns as bc
    where bc.board_id = current_setting('test.rpc_board')::uuid
  ),
  4,
  'create_board_with_columns creates a Board with four columns'
);

select lives_ok(
  'set constraints public.boards_have_a_column immediate',
  'a Board from create_board_with_columns passes the check at commit'
);
set constraints public.boards_have_a_column deferred;

select lives_ok(
  format(
    'insert into public.boards (id, project_id, name, position) values (%L, %L, %L, 5)',
    current_setting('test.bare_board'), current_setting('test.project'), 'No columns'
  ),
  'a Board row alone is accepted until the transaction ends'
);

select throws_ok(
  'set constraints public.boards_have_a_column immediate',
  'P0001',
  'A Board must have at least one column',
  'a Board without columns is refused when the transaction ends'
);

-- ---------------------------------------------------------------------------
-- Deleting the whole Board or Project
-- ---------------------------------------------------------------------------

select lives_ok(
  format('delete from public.boards where id = %L', current_setting('test.bare_board')),
  'a Board can be deleted in the transaction that created it'
);

select lives_ok(
  'set constraints public.boards_have_a_column immediate',
  'a Board deleted before the transaction ends is not checked for columns'
);

select lives_ok(
  format('delete from public.boards where id = %L', current_setting('test.board')),
  'deleting a Board deletes its last column with it'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format('delete from public.projects where id = %L', current_setting('test.whole_project')),
  'deleting a Project deletes its Boards and their columns'
);

set local role postgres;

select is(
  (
    select count(*)::integer
    from public.board_columns as bc
    where bc.project_id = current_setting('test.whole_project')::uuid
  ),
  0,
  'no column of the deleted Project is left'
);

select * from finish();
rollback;
