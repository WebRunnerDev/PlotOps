-- TASK-273: a person's own Notifications, marked as read and cleaned up.
--   1. `mark_notifications_read`: the listed ones.
--   2. `mark_notifications_read_in_scope`: one Project's, or all of them.
--   3. `cleanup_notifications_for_user`: read over 30 days ago, or unread and
--      created over 90 days ago.
-- All three are SECURITY DEFINER, so RLS does not keep them off another
-- person's rows: each section has a row of a teammate that has to stay as is.
-- Who gets which Notification is in `task_activity_and_notifications_test.sql`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

select set_config('test.me', 'c2730000-0000-0000-0000-000000000001', true);
select set_config('test.teammate', 'c2730000-0000-0000-0000-000000000002', true);
select set_config('test.team', 'c2730000-0000-0000-0000-000000000003', true);
select set_config('test.project', 'c2730000-0000-0000-0000-000000000004', true);
select set_config('test.other_project', 'c2730000-0000-0000-0000-000000000005', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  current_setting('test.' || who)::uuid,
  'authenticated', 'authenticated',
  'notifications-read-' || who || '@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
from unnest(array['me', 'teammate']) as who
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.me')::uuid, 'notifications-read-me'),
  (current_setting('test.teammate')::uuid, 'notifications-read-teammate')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.me')::uuid,
  'Notifications Read Fixture Team'
)
on conflict (id) do nothing;

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.teammate')::uuid,
  'contributor'
)
on conflict do nothing;

insert into public.projects (id, team_id, name, slug)
values
  (
    current_setting('test.project')::uuid,
    current_setting('test.team')::uuid,
    'Notifications Read', 'notifications-read'
  ),
  (
    current_setting('test.other_project')::uuid,
    current_setting('test.team')::uuid,
    'Notifications Read Other', 'notifications-read-other'
  )
on conflict (id) do nothing;

-- One Task per Project for the Notifications to point at.
insert into public.tasks (
  project_id, board_id, title, status, position, author_id, task_type
)
select
  b.project_id, b.id, 'Notified about', 'todo', 0,
  current_setting('test.me')::uuid, 'task'
from public.boards as b
where b.project_id in (
  current_setting('test.project')::uuid,
  current_setting('test.other_project')::uuid
);

-- A Notification named for its case: the name is its Task title.
create or replace function pg_temp.notify(
  p_name text,
  p_recipient text,
  p_project text,
  p_created_at timestamptz default now(),
  p_read_at timestamptz default null
)
returns void
language sql
as $$
  insert into public.notifications (
    recipient_id, project_id, task_id, kind, task_key, task_title,
    created_at, read_at
  )
  select
    current_setting(p_recipient)::uuid, t.project_id, t.id, 'assignment',
    t.task_key, p_name, p_created_at, p_read_at
  from public.tasks as t
  where t.project_id = current_setting(p_project)::uuid;
$$;

create or replace function pg_temp.ids(p_names text[])
returns uuid[]
language sql
as $$
  select array_agg(n.id)
  from public.notifications as n
  where n.task_title = any (p_names);
$$;

create or replace function pg_temp.read_at(p_name text)
returns timestamptz
language sql
as $$
  select n.read_at from public.notifications as n where n.task_title = p_name;
$$;

create or replace function pg_temp.is_kept(p_name text)
returns boolean
language sql
as $$
  select exists (
    select 1 from public.notifications as n where n.task_title = p_name
  );
$$;

create or replace function pg_temp.as_me()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('test.me'), true);
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', current_setting('test.me'), 'role', 'authenticated'
    )::text,
    true
  );
  execute 'set local role authenticated';
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. mark_notifications_read
-- ---------------------------------------------------------------------------

select pg_temp.notify('listed', 'test.me', 'test.project');
select pg_temp.notify('not listed', 'test.me', 'test.project');
select pg_temp.notify('listed, a teammate''s', 'test.teammate', 'test.project');
select pg_temp.notify(
  'listed, read before', 'test.me', 'test.project',
  '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'
);

select set_config(
  'test.listed',
  pg_temp.ids(
    array['listed', 'listed, a teammate''s', 'listed, read before']
  )::text,
  true
);

select pg_temp.as_me();
select public.mark_notifications_read(current_setting('test.listed')::uuid[]);
reset role;

select isnt(
  pg_temp.read_at('listed'), null,
  'a listed Notification is marked as read'
);
select is(
  pg_temp.read_at('not listed'), null,
  'a Notification that is not listed stays unread'
);
select is(
  pg_temp.read_at('listed, a teammate''s'), null,
  'a teammate''s Notification stays unread even when listed'
);
select is(
  pg_temp.read_at('listed, read before'), '2026-01-02T00:00:00Z'::timestamptz,
  'a Notification read before keeps the time it was read'
);

-- ---------------------------------------------------------------------------
-- 2. mark_notifications_read_in_scope
-- ---------------------------------------------------------------------------

select pg_temp.notify('in the Project', 'test.me', 'test.project');
select pg_temp.notify('in another Project', 'test.me', 'test.other_project');
select pg_temp.notify('in the Project, a teammate''s', 'test.teammate', 'test.project');
select pg_temp.notify(
  'in the Project, read before', 'test.me', 'test.project',
  '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'
);

select pg_temp.as_me();
select public.mark_notifications_read_in_scope(
  current_setting('test.project')::uuid
);
reset role;

select isnt(
  pg_temp.read_at('in the Project'), null,
  'a Notification of the given Project is marked as read'
);
select is(
  pg_temp.read_at('in another Project'), null,
  'a Notification of another Project stays unread'
);
select is(
  pg_temp.read_at('in the Project, a teammate''s'), null,
  'a teammate''s Notification of the given Project stays unread'
);
select is(
  pg_temp.read_at('in the Project, read before'),
  '2026-01-02T00:00:00Z'::timestamptz,
  'a Notification of the Project read before keeps the time it was read'
);

select pg_temp.notify('no scope', 'test.me', 'test.project');
select pg_temp.notify('no scope, another Project', 'test.me', 'test.other_project');
select pg_temp.notify('no scope, a teammate''s', 'test.teammate', 'test.project');

select pg_temp.as_me();
select public.mark_notifications_read_in_scope();
reset role;

select ok(
  pg_temp.read_at('no scope') is not null
    and pg_temp.read_at('no scope, another Project') is not null,
  'without a Project, Notifications of every Project are marked as read'
);
select is(
  pg_temp.read_at('no scope, a teammate''s'), null,
  'without a Project, a teammate''s Notification still stays unread'
);

-- ---------------------------------------------------------------------------
-- 3. cleanup_notifications_for_user
-- ---------------------------------------------------------------------------

select pg_temp.notify(
  'read 31 days ago', 'test.me', 'test.project',
  now() - interval '32 days', now() - interval '31 days'
);
-- Created past the unread limit: only the time it was read may count.
select pg_temp.notify(
  'read 29 days ago', 'test.me', 'test.project',
  now() - interval '100 days', now() - interval '29 days'
);
select pg_temp.notify(
  'unread for 91 days', 'test.me', 'test.project',
  now() - interval '91 days'
);
select pg_temp.notify(
  'unread for 89 days', 'test.me', 'test.project',
  now() - interval '89 days'
);
select pg_temp.notify(
  'read 31 days ago, a teammate''s', 'test.teammate', 'test.project',
  now() - interval '32 days', now() - interval '31 days'
);
select pg_temp.notify(
  'unread for 91 days, a teammate''s', 'test.teammate', 'test.project',
  now() - interval '91 days'
);

select pg_temp.as_me();
select public.cleanup_notifications_for_user();
reset role;

select ok(
  not pg_temp.is_kept('read 31 days ago'),
  'a Notification read over 30 days ago is deleted'
);
select ok(
  pg_temp.is_kept('read 29 days ago'),
  'a Notification read under 30 days ago is kept, however old it is'
);
select ok(
  not pg_temp.is_kept('unread for 91 days'),
  'a Notification unread for over 90 days is deleted'
);
select ok(
  pg_temp.is_kept('unread for 89 days'),
  'a Notification unread for under 90 days is kept'
);
select ok(
  pg_temp.is_kept('read 31 days ago, a teammate''s'),
  'a teammate''s Notification read over 30 days ago is kept'
);
select ok(
  pg_temp.is_kept('unread for 91 days, a teammate''s'),
  'a teammate''s Notification unread for over 90 days is kept'
);

select * from finish();
rollback;
