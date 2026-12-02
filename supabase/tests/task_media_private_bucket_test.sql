-- BUG-170: task-media is private, and the orphan sweep lists only files whose
-- Task is gone (and old enough to rule out an in-flight delete).
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

select set_config('test.owner', 'b1701111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'b1702222-2222-2222-2222-222222222222', true);
select set_config('test.project', 'b1703333-3333-3333-3333-333333333333', true);
select set_config('test.task', 'b1704444-4444-4444-4444-444444444444', true);
select set_config('test.gone_task', 'b1705555-5555-5555-5555-555555555555', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner-170@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'owner-170')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Team 170');

insert into public.projects (id, team_id, name, slug)
values (current_setting('test.project')::uuid, current_setting('test.team')::uuid, 'P170', 'p170');

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select
  current_setting('test.task')::uuid,
  current_setting('test.project')::uuid,
  b.id,
  'Media task',
  'todo',
  0,
  current_setting('test.owner')::uuid,
  'task'
from public.boards as b
where b.project_id = current_setting('test.project')::uuid
limit 1;

insert into storage.objects (bucket_id, name, owner, created_at)
values
  -- live Task, old file: kept
  ('task-media', current_setting('test.owner') || '/' || current_setting('test.task') || '/live.png',
   current_setting('test.owner')::uuid, now() - interval '2 days'),
  -- Task gone, old file: orphan
  ('task-media', current_setting('test.owner') || '/' || current_setting('test.gone_task') || '/gone.png',
   current_setting('test.owner')::uuid, now() - interval '2 days'),
  -- Task gone, fresh file: still in the grace period
  ('task-media', current_setting('test.owner') || '/' || current_setting('test.gone_task') || '/fresh.png',
   current_setting('test.owner')::uuid, now()),
  -- not under a Task folder at all: orphan
  ('task-media', current_setting('test.owner') || '/not-a-uuid/stray.png',
   current_setting('test.owner')::uuid, now() - interval '2 days');

select is(
  (select public from storage.buckets where id = 'task-media'),
  false,
  'task-media is a private bucket'
);

select set_eq(
  $$select name from public.task_media_orphan_paths(1000)
    where name like current_setting('test.owner') || '/%'$$,
  array[
    current_setting('test.owner') || '/' || current_setting('test.gone_task') || '/gone.png',
    current_setting('test.owner') || '/not-a-uuid/stray.png'
  ],
  'orphans are old files whose Task does not exist'
);

select ok(
  not has_function_privilege('anon', 'public.task_media_orphan_paths(integer)', 'execute'),
  'anon cannot list orphaned media'
);

select ok(
  not has_function_privilege('authenticated', 'public.task_media_orphan_paths(integer)', 'execute'),
  'authenticated cannot list orphaned media'
);

select ok(
  has_function_privilege('service_role', 'public.task_media_orphan_paths(integer)', 'execute'),
  'service_role lists orphaned media'
);

-- A deleted Task's files become orphans.
update public.tasks set archived_at = now() where id = current_setting('test.task')::uuid;
delete from public.tasks where id = current_setting('test.task')::uuid;

select ok(
  current_setting('test.owner') || '/' || current_setting('test.task') || '/live.png'
    in (select name from public.task_media_orphan_paths(1000)),
  'files of a deleted Task are orphans'
);

select is(
  (select count(*)::integer from public.task_media_orphan_paths(1)),
  1,
  'p_limit caps the batch'
);

select * from finish();
rollback;
