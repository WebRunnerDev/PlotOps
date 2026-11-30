-- #420: a Label on an archived Task can be deleted, moved to another Project,
-- and its Project deleted. Editing an archived Task's labels is still blocked.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

select set_config('test.owner', 'f1111111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'f2222222-2222-2222-2222-222222222222', true);
select set_config('test.project', 'f3333333-3333-3333-3333-333333333331', true);
select set_config('test.project_target', 'f3333333-3333-3333-3333-333333333332', true);
select set_config('test.task', 'f4444444-4444-4444-4444-444444444441', true);
select set_config('test.label_bug', 'f5555555-5555-5555-5555-555555555551', true);
select set_config('test.label_moved', 'f5555555-5555-5555-5555-555555555552', true);
select set_config('test.label_kept', 'f5555555-5555-5555-5555-555555555553', true);
select set_config('test.label_free', 'f5555555-5555-5555-5555-555555555554', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated',
  'archived-label-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'archived-label-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Archived Label Fixture Team'
)
on conflict (id) do nothing;

insert into public.projects (id, team_id, name, slug)
values
  (
    current_setting('test.project')::uuid,
    current_setting('test.team')::uuid,
    'Archived Label Fixture',
    'archived-label-fixture'
  ),
  (
    current_setting('test.project_target')::uuid,
    current_setting('test.team')::uuid,
    'Archived Label Target',
    'archived-label-target'
  )
on conflict (id) do nothing;

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
select
  current_setting('test.task')::uuid,
  current_setting('test.project')::uuid,
  b.id,
  'Labelled task', 'todo', 0,
  current_setting('test.owner')::uuid, 'task'
from public.boards as b
where b.project_id = current_setting('test.project')::uuid
limit 1;

insert into public.labels (id, project_id, name, color)
values
  (current_setting('test.label_bug')::uuid, current_setting('test.project')::uuid, 'bug', 'red'),
  (current_setting('test.label_moved')::uuid, current_setting('test.project')::uuid, 'moved', 'blue'),
  (current_setting('test.label_kept')::uuid, current_setting('test.project')::uuid, 'kept', 'green'),
  (current_setting('test.label_free')::uuid, current_setting('test.project')::uuid, 'free', 'gray');

insert into public.task_labels (task_id, label_id)
values
  (current_setting('test.task')::uuid, current_setting('test.label_bug')::uuid),
  (current_setting('test.task')::uuid, current_setting('test.label_moved')::uuid),
  (current_setting('test.task')::uuid, current_setting('test.label_kept')::uuid);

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

select pg_temp.as_user(current_setting('test.owner')::uuid);

select is(
  public.archive_tasks(array[current_setting('test.task')::uuid]),
  1,
  'fixture: the labelled Task is archived'
);

-- The archived Task itself stays read-only.
select throws_ok(
  format(
    'delete from public.task_labels where task_id = %L and label_id = %L',
    current_setting('test.task'),
    current_setting('test.label_kept')
  ),
  'P0001',
  'Task is archived and cannot be modified',
  'removing a live Label from an archived Task is still blocked'
);

select throws_ok(
  format(
    'insert into public.task_labels (task_id, label_id) values (%L, %L)',
    current_setting('test.task'),
    current_setting('test.label_free')
  ),
  'P0001',
  'Task is archived and cannot be modified',
  'adding a Label to an archived Task is still blocked'
);

-- Deleting a Label cascades through the archived Task's link.
select lives_ok(
  format(
    'delete from public.labels where id = %L',
    current_setting('test.label_bug')
  ),
  'a Label on an archived Task can be deleted'
);

select ok(
  not exists (
    select 1
    from public.labels as l
    where l.id = current_setting('test.label_bug')::uuid
  ),
  'the deleted Label is gone'
);

-- Moving a Label drops its links, including the archived Task's.
select lives_ok(
  format(
    'select public.move_project_label(%L, %L)',
    current_setting('test.label_moved'),
    current_setting('test.project_target')
  ),
  'a Label on an archived Task can be moved to another Project'
);

reset role;

select is(
  (
    select l.project_id
    from public.labels as l
    where l.id = current_setting('test.label_moved')::uuid
  ),
  current_setting('test.project_target')::uuid,
  'the moved Label belongs to the target Project'
);

select is(
  (
    select array_agg(tl.label_id order by tl.label_id)
    from public.task_labels as tl
    where tl.task_id = current_setting('test.task')::uuid
  ),
  array[current_setting('test.label_kept')::uuid],
  'only the untouched Label is still on the archived Task'
);

-- Project DELETE cascades to labels and tasks; the archived Task still has a Label.
select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format(
    'delete from public.projects where id = %L',
    current_setting('test.project')
  ),
  'a Project with a labelled archived Task can be deleted'
);

reset role;

select ok(
  not exists (
    select 1
    from public.tasks as t
    where t.id = current_setting('test.task')::uuid
  )
  and not exists (
    select 1
    from public.labels as l
    where l.project_id = current_setting('test.project')::uuid
  ),
  'the Project''s Tasks and Labels are gone'
);

select * from finish();
rollback;
