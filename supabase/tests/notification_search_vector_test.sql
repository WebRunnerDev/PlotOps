-- TASK-225: the Notification search reads a stored tsvector of each
-- Notification's own text instead of computing to_tsvector three times per
-- row, and returns the same rows in the same order as before.
--
-- Expected lists were taken from list_notifications_for_recipient before the
-- change (20261122120000). Each query reaches the rows through one branch of
-- the search: text match, typo, morphology, Kind words, Project name.
begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

select set_config('test.recipient', 'f2251111-1111-1111-1111-111111111111', true);
select set_config('test.other', 'f2251111-1111-1111-1111-111111111112', true);
select set_config('test.team', 'f2252222-2222-2222-2222-222222222222', true);
select set_config('test.zephyr', 'f2253333-3333-3333-3333-333333333331', true);
select set_config('test.quartz', 'f2253333-3333-3333-3333-333333333332', true);
select set_config('test.fly', 'f2253333-3333-3333-3333-333333333333', true);
select set_config('test.fly_task', 'f2254444-4444-4444-4444-444444444443', true);
select set_config('test.zephyr_task', 'f2254444-4444-4444-4444-444444444441', true);
select set_config('test.quartz_task', 'f2254444-4444-4444-4444-444444444442', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  u.id, 'authenticated', 'authenticated', u.email, crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
from (
  values
    (current_setting('test.recipient')::uuid, 'task225-recipient@test.com'),
    (current_setting('test.other')::uuid, 'task225-other@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.recipient')::uuid, 'task225-recipient'),
  (current_setting('test.other')::uuid, 'task225-other')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.recipient')::uuid, 'TASK-225 Team');

insert into public.team_members (team_id, user_id, role)
values (current_setting('test.team')::uuid, current_setting('test.other')::uuid, 'contributor');

insert into public.projects (id, team_id, name, slug)
values
  (current_setting('test.zephyr')::uuid, current_setting('test.team')::uuid, 'Zephyr Board Project', 'task225-zephyr'),
  (current_setting('test.quartz')::uuid, current_setting('test.team')::uuid, 'Quartz', 'task225-quartz'),
  (current_setting('test.fly')::uuid, current_setting('test.team')::uuid, 'Fly Zone', 'task225-fly');

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select v.id, v.project_id, b.id, 'Fixture', 'todo', 0, current_setting('test.recipient')::uuid, 'task'
from (
  values
    (current_setting('test.zephyr_task')::uuid, current_setting('test.zephyr')::uuid),
    (current_setting('test.quartz_task')::uuid, current_setting('test.quartz')::uuid),
    (current_setting('test.fly_task')::uuid, current_setting('test.fly')::uuid)
) as v (id, project_id)
join lateral (select id from public.boards where project_id = v.project_id limit 1) as b on true;

-- Only the rows below: drop what the Task inserts fanned out.
delete from public.notifications
where recipient_id in (current_setting('test.recipient')::uuid, current_setting('test.other')::uuid);

insert into public.notifications (
  id, recipient_id, project_id, task_id, kind, task_key, task_title, metadata, created_at
)
select
  v.id::uuid,
  coalesce(v.recipient, current_setting('test.recipient'))::uuid,
  current_setting('test.' || v.project)::uuid,
  current_setting('test.' || v.project || '_task')::uuid,
  v.kind, v.task_key, v.task_title, v.metadata::jsonb,
  '2026-12-01 12:00:00+00'::timestamptz + v.minute * interval '1 minute'
from (
  values
    ('f2255555-0000-0000-0000-000000000001', null, 'zephyr', 'status_change', 'SRCH-101', 'Alpha milestone', '{"from":"todo","to":"done"}', 1),
    ('f2255555-0000-0000-0000-000000000002', null, 'zephyr', 'assignment', 'SRCH-102', 'Fix login redirect', '{}', 2),
    ('f2255555-0000-0000-0000-000000000003', null, 'zephyr', 'comment', 'SRCH-103', 'Beta', '{"excerpt":"Please check the webhook retry path"}', 3),
    ('f2255555-0000-0000-0000-000000000004', null, 'quartz', 'priority_change', 'QRZ-1', 'Gamma', '{"from":"low","to":"urgent"}', 4),
    ('f2255555-0000-0000-0000-000000000005', null, 'zephyr', 'mention', 'SRCH-104', 'Миграция индексов', '{"excerpt":"Посмотри миграцию"}', 5),
    ('f2255555-0000-0000-0000-000000000006', null, 'zephyr', 'title_change', 'SRCH-105', 'Running reports nightly', '{}', 6),
    ('f2255555-0000-0000-0000-000000000007', null, 'zephyr', 'labels_change', 'SRCH-106', 'Delta', '{"added":["backend"]}', 7),
    ('f2255555-0000-0000-0000-000000000008', current_setting('test.other'), 'zephyr', 'assignment', 'SRCH-107', 'Fix login redirect (other)', '{}', 8),
    ('f2255555-0000-0000-0000-000000000009', null, 'zephyr', 'sprint_change', 'SRCH-108', 'Epsilon', '{}', 9),
    ('f2255555-0000-0000-0000-00000000000a', null, 'zephyr', 'sprint_change', 'SRCH-109', 'Zeta', '{}', 9),
    ('f2255555-0000-0000-0000-00000000000b', null, 'quartz', 'title_change', 'SRCH-110', 'Fly fishing', '{}', 10),
    ('f2255555-0000-0000-0000-00000000000c', null, 'fly', 'title_change', 'SRCH-111', 'Pony', '{}', 11),
    ('f2255555-0000-0000-0000-00000000000d', null, 'quartz', 'title_change', 'SRCH-112', 'Pony in Quartz', '{}', 12)
) as v (id, recipient, project, kind, task_key, task_title, metadata, minute);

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

-- Titles the recipient's search returns, in order.
create or replace function pg_temp.search(
  q text,
  project uuid default null,
  lim int default 30,
  off int default 0,
  kinds text[] default null,
  extra text[] default null
)
returns text[]
language plpgsql
as $$
declare
  result text[];
begin
  perform pg_temp.as_user(current_setting('test.recipient')::uuid);
  select coalesce(array_agg(r.task_title order by r.ordinality), '{}')
    into result
  from public.list_notifications_for_recipient(q, project, lim, off, kinds, extra)
    with ordinality as r
  ;
  execute 'set local role postgres';
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Same rows, same order. Newest first; equal times by id, descending.
-- ---------------------------------------------------------------------------

select is(
  pg_temp.search(null),
  array['Pony in Quartz', 'Pony', 'Fly fishing', 'Zeta', 'Epsilon', 'Delta', 'Running reports nightly',
        'Миграция индексов', 'Gamma', 'Beta', 'Fix login redirect', 'Alpha milestone'],
  'no text lists every Notification of the recipient, newest first, and none of another user'
);

select is(
  pg_temp.search(null, lim => 3, off => 2),
  array['Fly fishing', 'Zeta', 'Epsilon'],
  'a page skips the offset and stops at the limit'
);

select is(
  pg_temp.search(null, current_setting('test.quartz')::uuid),
  array['Pony in Quartz', 'Fly fishing', 'Gamma'],
  'a Project filter lists only that Project''s Notifications'
);

select is(
  pg_temp.search('zephyr', current_setting('test.quartz')::uuid),
  '{}'::text[],
  'a Project filter drops matches from other Projects'
);

select is(
  pg_temp.search('login'),
  array['Fix login redirect'],
  'a word of the title finds the Notification'
);

select is(
  pg_temp.search('srch-10'),
  array['Pony in Quartz', 'Pony', 'Fly fishing', 'Zeta', 'Epsilon', 'Delta', 'Running reports nightly',
        'Миграция индексов', 'Beta', 'Fix login redirect', 'Alpha milestone'],
  'part of a Task key finds every Notification with that key'
);

select is(
  pg_temp.search('webhook'),
  array['Beta'],
  'a word of the metadata finds the Notification'
);

select is(
  pg_temp.search('quartz'),
  array['Pony in Quartz', 'Fly fishing', 'Gamma'],
  'the Project name finds the Project''s Notifications'
);

select is(
  pg_temp.search('urgent'),
  array['Gamma'],
  'a Priority word finds the priority change'
);

select is(
  pg_temp.search('упомянули'),
  array['Миграция индексов'],
  'a Kind word finds the Notification of that Kind'
);

select is(
  pg_temp.search('logn'),
  array['Gamma', 'Fix login redirect'],
  'a typo finds the Notification by word similarity'
);

select is(
  pg_temp.search('alpah'),
  array['Alpha milestone'],
  'a misspelt title finds the Notification by title similarity'
);

select is(
  pg_temp.search('миграции'),
  array['Миграция индексов'],
  'another Russian form of a title word finds the Notification'
);

select is(
  pg_temp.search('flies'),
  array['Pony', 'Fly fishing'],
  'another English form finds a title word and a Project name word'
);

select is(
  pg_temp.search('flies ponies'),
  array['Pony'],
  'two English forms match together across the Project name and the title'
);

select is(
  pg_temp.search('zzqx'),
  '{}'::text[],
  'a word nowhere in the Notifications finds nothing'
);

select is(
  pg_temp.search('zzqx', kinds => array['labels_change']),
  array['Delta'],
  'a Kind the client matched from the text finds Notifications of that Kind'
);

select is(
  pg_temp.search('zzqx', extra => array['backend']),
  array['Delta'],
  'an extra pattern from the client finds it in the metadata'
);

select is(
  pg_temp.search('%'),
  '{}'::text[],
  'a percent sign is matched literally, not as a wildcard'
);

-- ---------------------------------------------------------------------------
-- The stored vector follows the text and cannot be written by a client
-- ---------------------------------------------------------------------------

-- Fixture rows reused for these cases.
select set_config('test.n_retitled', 'f2255555-0000-0000-0000-000000000002', true);
select set_config('test.n_client_vector', 'f2255555-0000-0000-0000-00000000000b', true);

update public.notifications
set task_title = 'Fly away'
where id = current_setting('test.n_retitled')::uuid;

select is(
  pg_temp.search('flies'),
  array['Pony', 'Fly fishing', 'Fly away'],
  'a title changed after the insert is found by another English form'
);

select pg_temp.as_user(current_setting('test.recipient')::uuid);

update public.notifications
set search_vector = to_tsvector('simple', 'garbage')
where id = current_setting('test.n_client_vector')::uuid;

select is(
  pg_temp.search('garbage'),
  '{}'::text[],
  'a vector the recipient writes is replaced by the vector of the text'
);

-- As postgres: the check reads every row, past RLS.
set local role postgres;

-- A stored vector differs from the vector of its row's text when the text
-- changed and the trigger did not run, or when a search function changed
-- after the row was written and the migration did not recompute the vectors
-- (see the migration header). Every row in the table, the seed's included.
-- Here every row is written after the last migration, so only the first
-- cause can show; the second shows on a database with older rows.
select is_empty(
  $$
    select n.id::text
    from public.notifications as n
    where n.search_vector is distinct from public.notification_search_vector(
      public.notification_search_document(
        n.task_key,
        n.task_title,
        n.kind,
        n.metadata,
        null
      )
    )
  $$,
  'every stored Notification vector is the vector of its current text'
);

select * from finish();
rollback;
