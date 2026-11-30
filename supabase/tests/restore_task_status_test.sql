-- #419: restoring an archived Task keeps the status the client asked for when
-- its Board has that column, and the old status otherwise.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select set_config('test.owner', 'e1111111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('test.project', 'e3333333-3333-3333-3333-333333333333', true);
select set_config('test.task_moved', 'e4444444-4444-4444-4444-444444444441', true);
select set_config('test.task_unknown', 'e4444444-4444-4444-4444-444444444442', true);
select set_config('test.task_plain', 'e4444444-4444-4444-4444-444444444443', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated',
  'restore-status-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'restore-status-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Restore Status Fixture Team'
)
on conflict (id) do nothing;

-- The project trigger seeds a Board with todo / in_progress / in_review / done.
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Restore Status Fixture',
  'restore-status-fixture'
)
on conflict (id) do nothing;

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

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type
)
values
  (
    current_setting('test.task_moved')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Restored into another column', 'in_review', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.task_unknown')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Restored with an unknown status', 'in_review', 1,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.task_plain')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'Restored without a status', 'in_review', 2,
    current_setting('test.owner')::uuid, 'task'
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

select pg_temp.as_user(current_setting('test.owner')::uuid);

select is(
  public.archive_tasks(array[
    current_setting('test.task_moved')::uuid,
    current_setting('test.task_unknown')::uuid,
    current_setting('test.task_plain')::uuid
  ]),
  3,
  'fixture: three in_review Tasks are archived'
);

-- What restoreTaskRecord sends: archived_at, position and status.
update public.tasks
set archived_at = null, position = 7, status = 'in_progress'
where id = current_setting('test.task_moved')::uuid;

update public.tasks
set archived_at = null, position = 8, status = 'ghost'
where id = current_setting('test.task_unknown')::uuid;

update public.tasks
set archived_at = null, position = 9
where id = current_setting('test.task_plain')::uuid;

reset role;

select is(
  (
    select t.status
    from public.tasks as t
    where t.id = current_setting('test.task_moved')::uuid
  ),
  'in_progress',
  'restore keeps the requested status when the Board has that column'
);

select is(
  (
    select t.position
    from public.tasks as t
    where t.id = current_setting('test.task_moved')::uuid
  ),
  7,
  'restore keeps the requested position'
);

select ok(
  (
    select t.archived_at is null and t.archived_by is null
    from public.tasks as t
    where t.id = current_setting('test.task_moved')::uuid
  ),
  'the Task is restored'
);

select is(
  (
    select array_agg(c.from_status || '>' || c.to_status)
    from public.task_status_changes as c
    where c.task_id = current_setting('test.task_moved')::uuid
      and c.from_status is not null
  ),
  array['in_review>in_progress'],
  'the column change on restore is recorded in status history'
);

select is(
  (
    select t.status
    from public.tasks as t
    where t.id = current_setting('test.task_unknown')::uuid
  ),
  'in_review',
  'restore keeps the old status when the requested one is not a column'
);

select is(
  (
    select t.position
    from public.tasks as t
    where t.id = current_setting('test.task_unknown')::uuid
  ),
  8,
  'restore with an unknown status still takes the requested position'
);

select is(
  (
    select t.status
    from public.tasks as t
    where t.id = current_setting('test.task_plain')::uuid
  ),
  'in_review',
  'restore without a status keeps the old one'
);

select ok(
  not exists (
    select 1
    from public.task_status_changes as c
    where c.task_id in (
        current_setting('test.task_unknown')::uuid,
        current_setting('test.task_plain')::uuid
      )
      and c.from_status is not null
  ),
  'a restore that keeps the column records no status change'
);

select * from finish();
rollback;
