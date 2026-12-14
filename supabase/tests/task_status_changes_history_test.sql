-- TASK-231: status history keeps the real time of each change and outlives
-- the Board it was recorded on.
--   1. Two status changes in one transaction get different `changed_at`
--      (wall clock, not transaction time).
--   2. Deleting a Board the Task has moved off keeps the Task's history
--      recorded on that Board, with `board_id` cleared.
begin;
create extension if not exists pgtap with schema extensions;

select plan(2);

select set_config('test.owner', 'c2310000-0000-0000-0000-000000000001', true);
select set_config('test.team', 'c2310000-0000-0000-0000-000000000002', true);
select set_config('test.project', 'c2310000-0000-0000-0000-000000000003', true);
select set_config('test.old_board', 'c2310000-0000-0000-0000-000000000004', true);
select set_config('test.task_moved_twice', 'c2310000-0000-0000-0000-000000000005', true);
select set_config('test.task_moved_off', 'c2310000-0000-0000-0000-000000000006', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated',
  'status-history-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'status-history-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Status History Fixture Team'
)
on conflict (id) do nothing;

-- The project trigger seeds a Board with todo / in_progress / in_review / done.
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Status History Fixture',
  'status-history-fixture'
)
on conflict (id) do nothing;

select set_config(
  'test.main_board',
  (
    select b.id::text
    from public.boards as b
    where b.project_id = current_setting('test.project')::uuid
    limit 1
  ),
  true
);

-- A second Board the Task starts on and later leaves.
insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.old_board')::uuid,
  current_setting('test.project')::uuid,
  'Old Board',
  1
);

insert into public.board_columns (id, project_id, board_id, name, position)
values (
  'backlog',
  current_setting('test.project')::uuid,
  current_setting('test.old_board')::uuid,
  'Backlog',
  0
);

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
values
  (
    current_setting('test.task_moved_twice')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.main_board')::uuid,
    'Moved twice in one transaction', 'todo', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.task_moved_off')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.old_board')::uuid,
    'Moved off the old Board', 'backlog', 0,
    current_setting('test.owner')::uuid, 'task'
  );

-- ---------------------------------------------------------------------------
-- 1. Two changes in one transaction
-- ---------------------------------------------------------------------------

update public.tasks
set status = 'in_progress'
where id = current_setting('test.task_moved_twice')::uuid;

update public.tasks
set status = 'in_review'
where id = current_setting('test.task_moved_twice')::uuid;

select ok(
  (
    select c.changed_at
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_moved_twice')::uuid
      and c.to_status = 'in_review'
  ) > (
    select c.changed_at
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_moved_twice')::uuid
      and c.to_status = 'in_progress'
  ),
  'a second status change in the same transaction is recorded later than the first'
);

-- ---------------------------------------------------------------------------
-- 2. Deleting a Board the Task moved off
-- ---------------------------------------------------------------------------

update public.tasks
set board_id = current_setting('test.main_board')::uuid, status = 'todo'
where id = current_setting('test.task_moved_off')::uuid;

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

-- The owner deletes the now empty Board, as the Boards settings do.
select pg_temp.as_user(current_setting('test.owner')::uuid);

delete from public.boards
where id = current_setting('test.old_board')::uuid;

reset role;

select results_eq(
  $$
    select c.board_id, c.from_status, c.to_status, c.to_status_name
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_moved_off')::uuid
    order by c.changed_at
  $$,
  $$
    values
      (null::uuid, null::text, 'backlog'::text, 'Backlog'::text),
      (current_setting('test.main_board')::uuid, 'backlog'::text, 'todo'::text, 'To Do'::text)
  $$,
  'deleting a Board keeps the history recorded on it, with the Board cleared'
);

select * from finish();
rollback;
