-- #424 BUG-186: a drop renumbers whole columns, so `persist_task_moves` gets
-- Tasks the drag only reordered. Those carry `"keep_status": true` and the
-- status the dragging user's Board showed: the RPC moves such a Task only
-- while it still has that status, and never writes a status for it. A status
-- another Member changed meanwhile stays theirs (no revert, no Activity in
-- the dragging user's name). Items without the flag move and gate as before.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

select set_config('test.owner', 'e4111111-1111-1111-1111-111111111111', true);
select set_config('test.editor', 'e4222222-2222-2222-2222-222222222222', true);
select set_config('test.team', 'e4444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'e4555555-5555-5555-5555-555555555555', true);
-- Dragged by this user to the top of Done.
select set_config('test.dragged', 'e4666666-6666-6666-6666-666666666661', true);
-- Was in Done when the drag started; another Member moved it to In Progress.
select set_config('test.moved_away', 'e4666666-6666-6666-6666-666666666662', true);
-- Still in Done: only renumbered by the drop.
select set_config('test.sibling', 'e4666666-6666-6666-6666-666666666663', true);
-- Has an open blocker: may not enter Done.
select set_config('test.blocked', 'e4666666-6666-6666-6666-666666666664', true);
select set_config('test.blocker', 'e4666666-6666-6666-6666-666666666665', true);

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
    (current_setting('test.owner')::uuid, 'keep-status-owner@test.com'),
    (current_setting('test.editor')::uuid, 'keep-status-editor@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'keep-status-owner'),
  (current_setting('test.editor')::uuid, 'keep-status-editor')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Keep Status Team'
);

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.editor')::uuid,
  'contributor'
);

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Keep Status Fixture',
  'keep-status-fixture'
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

-- The state after the other Member's move: moved_away is already in
-- In Progress, while the dragging user's Board still shows it in Done.
insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
values
  (
    current_setting('test.dragged')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Dragged', 'in_review', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.moved_away')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Moved away by another Member', 'in_progress', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.sibling')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Sibling in Done', 'done', 1,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.blocked')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Blocked', 'todo', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.blocker')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Open blocker', 'todo', 1,
    current_setting('test.owner')::uuid, 'task'
  );

insert into public.task_links (project_id, source_task_id, target_task_id, kind)
values (
  current_setting('test.project')::uuid,
  current_setting('test.blocker')::uuid,
  current_setting('test.blocked')::uuid,
  'blocks'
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

create or replace function pg_temp.status_of(p_task text)
returns text
language sql
as $$
  select t.status from public.tasks as t
  where t.id = current_setting(p_task)::uuid;
$$;

create or replace function pg_temp.position_of(p_task text)
returns integer
language sql
as $$
  select t.position from public.tasks as t
  where t.id = current_setting(p_task)::uuid;
$$;

create or replace function pg_temp.activity_rows(p_task text)
returns bigint
language sql
as $$
  select count(*) from public.activity_log as a
  where a.task_id = current_setting(p_task)::uuid;
$$;

create or replace function pg_temp.status_notifications(p_task text)
returns bigint
language sql
as $$
  select count(*) from public.notifications as n
  where n.task_id = current_setting(p_task)::uuid
    and n.kind = 'status_change';
$$;

-- ---------------------------------------------------------------------------
-- The drop: the dragged Task to the top of Done, its Done siblings renumbered
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.editor')::uuid);

select lives_ok(
  format(
    $sql$select public.persist_task_moves(%L::uuid, %L::jsonb)$sql$,
    current_setting('test.board'),
    jsonb_build_array(
      jsonb_build_object(
        'id', current_setting('test.dragged'),
        'position', 0,
        'status', 'done'
      ),
      jsonb_build_object(
        'id', current_setting('test.moved_away'),
        'position', 1,
        'status', 'done',
        'keep_status', true
      ),
      jsonb_build_object(
        'id', current_setting('test.sibling'),
        'position', 2,
        'status', 'done',
        'keep_status', true
      )
    )::text
  ),
  'A drop with renumbered siblings saves'
);

set local role postgres;

select is(
  pg_temp.status_of('test.dragged'), 'done',
  'The dragged Task takes the status the drop set'
);

select is(
  pg_temp.position_of('test.dragged'), 0,
  'The dragged Task takes the position the drop set'
);

select is(
  pg_temp.activity_rows('test.dragged'), 1::bigint,
  'The dragged Task''s status change is in its Activity'
);

select is(
  pg_temp.status_of('test.moved_away'), 'in_progress',
  'A renumbered Task another Member moved meanwhile keeps their status'
);

select is(
  pg_temp.position_of('test.moved_away'), 0,
  'A renumbered Task another Member moved meanwhile keeps its position'
);

select is(
  pg_temp.activity_rows('test.moved_away'), 0::bigint,
  'A renumbered Task another Member moved meanwhile gets no Activity'
);

select is(
  pg_temp.status_notifications('test.moved_away'), 0::bigint,
  'A renumbered Task another Member moved meanwhile notifies no one'
);

select is(
  pg_temp.position_of('test.sibling'), 2,
  'A renumbered Task still in the expected status takes its new position'
);

select is(
  pg_temp.status_of('test.sibling'), 'done',
  'A renumbered Task still in the expected status keeps it'
);

select is(
  pg_temp.activity_rows('test.sibling'), 0::bigint,
  'A renumbered Task still in the expected status gets no Activity'
);

-- ---------------------------------------------------------------------------
-- Items without the flag: the Done gate and the required status as before
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.editor')::uuid);

select throws_ok(
  format(
    $sql$select public.persist_task_moves(%L::uuid, %L::jsonb)$sql$,
    current_setting('test.board'),
    jsonb_build_array(
      jsonb_build_object(
        'id', current_setting('test.blocked'),
        'position', 0,
        'status', 'done'
      )
    )::text
  ),
  'P0001',
  'A Task cannot enter Done while an open blocker exists',
  'A dragged Task with an open blocker still cannot enter Done'
);

select throws_ok(
  format(
    $sql$select public.persist_task_moves(%L::uuid, %L::jsonb)$sql$,
    current_setting('test.board'),
    jsonb_build_array(
      jsonb_build_object(
        'id', current_setting('test.sibling'),
        'position', 0,
        'keep_status', true
      )
    )::text
  ),
  'P0001',
  'Each update requires id, position, and status',
  'A renumbered Task still needs the status it is expected to have'
);

set local role postgres;

select is(
  pg_temp.status_of('test.blocked'), 'todo',
  'The refused Task stays where it was'
);

select * from finish();
rollback;
