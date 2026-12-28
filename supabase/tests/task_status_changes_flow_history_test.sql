-- TASK-293: the status history behind the flow reports (ADR 0037).
--   1. `record_task_status_change`: a row for a created Task, for each move and
--      for a move to another Board; none for an update that moves nothing.
--   2. `get_board_flow_history`: `p_since`, archived Tasks, Epics, other
--      Boards, and RLS (someone without access to the Project gets nothing).
-- What the clock and a deleted Board do to the history is in
-- `task_status_changes_history_test.sql`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

select set_config('test.owner', 'c2930000-0000-0000-0000-000000000001', true);
select set_config('test.outsider', 'c2930000-0000-0000-0000-000000000002', true);
select set_config('test.team', 'c2930000-0000-0000-0000-000000000003', true);
select set_config('test.project', 'c2930000-0000-0000-0000-000000000004', true);
select set_config('test.other_board', 'c2930000-0000-0000-0000-000000000005', true);
-- Trigger cases.
select set_config('test.task_moved', 'c2930000-0000-0000-0000-000000000011', true);
select set_config('test.task_changes_board', 'c2930000-0000-0000-0000-000000000012', true);
select set_config('test.task_same_status', 'c2930000-0000-0000-0000-000000000013', true);
-- RPC cases, on a Board of their own but for the Task of another Board.
select set_config('test.task_on_another_board', current_setting('test.task_moved'), true);
select set_config('test.flow_board', 'c2930000-0000-0000-0000-000000000006', true);
select set_config('test.task_moved_in_window', 'c2930000-0000-0000-0000-000000000021', true);
select set_config('test.task_moved_before_window', 'c2930000-0000-0000-0000-000000000022', true);
select set_config('test.task_archived_in_window', 'c2930000-0000-0000-0000-000000000023', true);
select set_config('test.task_archived_before_window', 'c2930000-0000-0000-0000-000000000024', true);
select set_config('test.epic', 'c2930000-0000-0000-0000-000000000025', true);
select set_config('test.since', '2026-06-01T00:00:00Z', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  current_setting('test.' || who)::uuid,
  'authenticated', 'authenticated',
  'flow-history-' || who || '@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
from unnest(array['owner', 'outsider']) as who
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'flow-history-owner'),
  (current_setting('test.outsider')::uuid, 'flow-history-outsider')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Flow History Fixture Team'
)
on conflict (id) do nothing;

-- The project trigger seeds a Board with todo / in_progress / in_review / done.
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Flow History Fixture',
  'flow-history-fixture'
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

insert into public.boards (id, project_id, name, position)
values
  (
    current_setting('test.other_board')::uuid,
    current_setting('test.project')::uuid,
    'Other Board',
    1
  ),
  (
    current_setting('test.flow_board')::uuid,
    current_setting('test.project')::uuid,
    'Flow Board',
    2
  );

-- `todo` on the other Board carries another name than on the main one.
insert into public.board_columns (id, project_id, board_id, name, position)
values
  ('todo', current_setting('test.project')::uuid, current_setting('test.other_board')::uuid, 'Queue', 0),
  ('todo', current_setting('test.project')::uuid, current_setting('test.flow_board')::uuid, 'To Do', 0),
  ('doing', current_setting('test.project')::uuid, current_setting('test.flow_board')::uuid, 'Doing', 1);

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
select
  current_setting('test.' || t.name)::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.' || t.board)::uuid,
  t.name, 'todo', t.position,
  current_setting('test.owner')::uuid,
  t.task_type::public.task_type
from (
  values
    ('task_moved', 'main_board', 0, 'task'),
    ('task_changes_board', 'main_board', 1, 'task'),
    ('task_same_status', 'main_board', 2, 'task'),
    ('task_moved_in_window', 'flow_board', 0, 'task'),
    ('task_moved_before_window', 'flow_board', 1, 'task'),
    ('task_archived_in_window', 'flow_board', 2, 'task'),
    ('task_archived_before_window', 'flow_board', 3, 'task'),
    ('epic', 'flow_board', 4, 'epic')
) as t (name, board, position, task_type);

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
-- 1. Trigger
-- ---------------------------------------------------------------------------

select results_eq(
  $$
    select c.project_id, c.board_id, c.from_status, c.from_status_name, c.to_status, c.to_status_name, c.source
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_moved')::uuid
  $$,
  $$
    values (
      current_setting('test.project')::uuid,
      current_setting('test.main_board')::uuid,
      null::text, null::text, 'todo'::text, 'To Do'::text, 'trigger'::text
    )
  $$,
  'a created Task gets one row, from nothing to its column'
);

update public.tasks
set status = 'in_progress'
where id = current_setting('test.task_moved')::uuid;

update public.tasks
set status = 'in_review'
where id = current_setting('test.task_moved')::uuid;

select results_eq(
  $$
    select c.from_status, c.from_status_name, c.to_status, c.to_status_name
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_moved')::uuid
      and c.from_status is not null
    order by c.changed_at
  $$,
  $$
    values
      ('todo'::text, 'To Do'::text, 'in_progress'::text, 'In Progress'::text),
      ('in_progress'::text, 'In Progress'::text, 'in_review'::text, 'In Review'::text)
  $$,
  'each move adds a row with both columns and their names'
);

update public.tasks
set board_id = current_setting('test.other_board')::uuid
where id = current_setting('test.task_changes_board')::uuid;

select results_eq(
  $$
    select c.board_id, c.from_status, c.from_status_name, c.to_status, c.to_status_name
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_changes_board')::uuid
      and c.from_status is not null
  $$,
  $$
    values (
      current_setting('test.other_board')::uuid,
      'todo'::text, 'To Do'::text, 'todo'::text, 'Queue'::text
    )
  $$,
  'a move to another Board adds a row even when the column id stays, each name from its own Board'
);

-- `status` is in the SET list, so the trigger fires and has to skip it itself.
update public.tasks
set status = status, title = 'Renamed'
where id = current_setting('test.task_same_status')::uuid;

select is(
  (
    select count(*)
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_same_status')::uuid
  ),
  1::bigint,
  'an update that leaves the column and the Board as they were adds no row'
);

-- ---------------------------------------------------------------------------
-- 2. get_board_flow_history
-- ---------------------------------------------------------------------------

update public.tasks
set status = 'doing'
where board_id = current_setting('test.flow_board')::uuid;

-- Put the recorded history on a calendar: moved in May, before `test.since`,
-- or in June, after it; created in April. The creation rows are written last,
-- so rows read in table order are not in time order.
update public.task_status_changes as c
set changed_at = case
  when c.task_id = current_setting('test.task_moved_before_window')::uuid
    then '2026-05-01T00:00:00Z'::timestamptz
  else '2026-06-10T00:00:00Z'::timestamptz
end
where c.board_id = current_setting('test.flow_board')::uuid
  and c.from_status is not null;

update public.task_status_changes as c
set changed_at = '2026-04-01T00:00:00Z'
where c.board_id = current_setting('test.flow_board')::uuid
  and c.from_status is null;

-- `tasks_archive_guard` archives at `now()` whatever date it is given.
alter table public.tasks disable trigger tasks_archive_guard;

update public.tasks
set archived_at = '2026-06-15T00:00:00Z'
where id = current_setting('test.task_archived_in_window')::uuid;

update public.tasks
set archived_at = '2026-05-15T00:00:00Z'
where id = current_setting('test.task_archived_before_window')::uuid;

alter table public.tasks enable trigger tasks_archive_guard;

create or replace function pg_temp.flow(p_since text)
returns jsonb
language sql
as $$
  select public.get_board_flow_history(
    current_setting('test.flow_board')::uuid,
    p_since::timestamptz
  );
$$;

-- Is this Task in the answer's `tasks` (key `id`) or `changes` (`task_id`)?
create or replace function pg_temp.has_task(p_rows jsonb, p_key text, p_task text)
returns boolean
language sql
as $$
  select exists (
    select 1
    from jsonb_array_elements(p_rows) as r
    where r ->> p_key = current_setting(p_task)
  );
$$;

select pg_temp.as_user(current_setting('test.owner')::uuid);

select set_config(
  'test.answer',
  pg_temp.flow(current_setting('test.since'))::text,
  true
);

select results_eq(
  $$
    select
      c ->> 'from_status', c ->> 'from_status_name',
      c ->> 'to_status', c ->> 'to_status_name',
      (c ->> 'changed_at')::timestamptz
    from jsonb_array_elements(current_setting('test.answer')::jsonb -> 'changes')
      with ordinality as x (c, n)
    where c ->> 'task_id' = current_setting('test.task_moved_in_window')
    order by n
  $$,
  $$
    values
      (null::text, null::text, 'todo'::text, 'To Do'::text, '2026-04-01T00:00:00Z'::timestamptz),
      ('todo'::text, 'To Do'::text, 'doing'::text, 'Doing'::text, '2026-06-10T00:00:00Z'::timestamptz)
  $$,
  'a Task moved after p_since comes with its whole history, oldest first'
);

select ok(
  not pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'changes',
    'task_id', 'test.task_moved_before_window'
  ),
  'a Task last moved before p_since has no changes in the answer'
);

select ok(
  pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'tasks',
    'id', 'test.task_moved_before_window'
  ),
  'a Task last moved before p_since is still among the Tasks'
);

select ok(
  pg_temp.has_task(
    pg_temp.flow('2026-04-15T00:00:00Z') -> 'changes',
    'task_id', 'test.task_moved_before_window'
  ),
  'an earlier p_since brings that Task''s changes in'
);

select ok(
  pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'tasks',
    'id', 'test.task_archived_in_window'
  ),
  'a Task archived after p_since is among the Tasks'
);

select is(
  (
    select t
    from jsonb_array_elements(current_setting('test.answer')::jsonb -> 'tasks') as t
    where t ->> 'id' = current_setting('test.task_archived_in_window')
  ),
  (
    select jsonb_build_object(
      'id', t.id,
      'key', t.task_key,
      'title', 'task_archived_in_window',
      'status', 'doing',
      'created_at', t.created_at,
      'archived_at', '2026-06-15T00:00:00Z'::timestamptz
    )
    from public.tasks as t
    where t.id = current_setting('test.task_archived_in_window')::uuid
  ),
  'a Task comes with its key, title, column, creation and archive dates'
);

select ok(
  not pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'tasks',
    'id', 'test.task_archived_before_window'
  ),
  'a Task archived before p_since is left out of the Tasks'
);

select ok(
  not pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'changes',
    'task_id', 'test.task_archived_before_window'
  ),
  'a Task archived before p_since brings no changes, though it moved later'
);

select ok(
  not pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'tasks',
    'id', 'test.epic'
  ),
  'an Epic is left out of the Tasks'
);

select ok(
  not pg_temp.has_task(
    current_setting('test.answer')::jsonb -> 'tasks',
    'id', 'test.task_on_another_board'
  ),
  'a Task of another Board is left out'
);

reset role;
select pg_temp.as_user(current_setting('test.outsider')::uuid);

select is(
  pg_temp.flow(current_setting('test.since')),
  '{"tasks": [], "changes": []}'::jsonb,
  'someone without access to the Project gets an empty history'
);

reset role;

select * from finish();
rollback;
