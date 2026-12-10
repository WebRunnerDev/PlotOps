-- #418: Task status FK to its Board's columns; delete_board_column moves
-- every Task on the column (archived included), with or without a target.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

select set_config('test.owner', 'd1111111-1111-1111-1111-111111111111', true);
select set_config('test.viewer', 'd5555555-5555-5555-5555-555555555555', true);
select set_config('test.team', 'd2222222-2222-2222-2222-222222222222', true);
select set_config('test.project', 'd3333333-3333-3333-3333-333333333333', true);
select set_config('test.task_active', 'd4444444-4444-4444-4444-444444444441', true);
select set_config('test.task_archived', 'd4444444-4444-4444-4444-444444444442', true);
select set_config('test.task_other', 'd4444444-4444-4444-4444-444444444443', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('test.owner')::uuid,
    'authenticated', 'authenticated',
    'delete-column-owner@test.com',
    crypt('x', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now()
  ),
  (
    current_setting('test.viewer')::uuid,
    'authenticated', 'authenticated',
    'delete-column-viewer@test.com',
    crypt('x', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now()
  )
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'delete-column-owner'),
  (current_setting('test.viewer')::uuid, 'delete-column-viewer')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Delete Column Fixture Team'
)
on conflict (id) do nothing;

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.viewer')::uuid,
  'viewer'
)
on conflict do nothing;

-- The project trigger seeds a Board with todo / in_progress / in_review / done.
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Delete Column Fixture',
  'delete-column-fixture'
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
    current_setting('test.task_active')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'In review, active', 'in_review', 0,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.task_archived')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'In review, archived', 'in_review', 1,
    current_setting('test.owner')::uuid, 'task'
  ),
  (
    current_setting('test.task_other')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.board')::uuid,
    'In progress', 'in_progress', 0,
    current_setting('test.owner')::uuid, 'task'
  );

select throws_ok(
  format(
    'insert into public.tasks (project_id, board_id, title, status, position, author_id, task_type)
     values (%L, %L, %L, %L, 0, %L, %L)',
    current_setting('test.project'),
    current_setting('test.board'),
    'Ghost',
    'ghost',
    current_setting('test.owner'),
    'task'
  ),
  '23503',
  null,
  'a Task cannot be created in a column its Board does not have'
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
  public.archive_tasks(array[current_setting('test.task_archived')::uuid]),
  1,
  'fixture: one in_review Task is archived'
);

select throws_ok(
  format(
    'select public.persist_task_moves(%L, %L::jsonb)',
    current_setting('test.board'),
    json_build_array(
      json_build_object(
        'id', current_setting('test.task_active'),
        'position', 0,
        'status', 'ghost'
      )
    )::text
  ),
  '23503',
  null,
  'persist_task_moves cannot write an unknown status'
);

select throws_ok(
  format(
    'select public.update_task_details(%L, %L::jsonb)',
    current_setting('test.task_active'),
    json_build_object('status', 'ghost')::text
  ),
  '23503',
  null,
  'update_task_details cannot write an unknown status'
);

select pg_temp.as_user(current_setting('test.viewer')::uuid);

select throws_ok(
  format(
    'select public.delete_board_column(%L, %L)',
    current_setting('test.board'),
    'in_review'
  ),
  '42501',
  'Only Manager+ can delete columns',
  'viewer cannot delete a column'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

-- No target, as an old client sends when the column looks empty.
select is(
  public.delete_board_column(current_setting('test.board')::uuid, 'in_review'),
  2,
  'without a target, every Task on the column is moved, archived included'
);

reset role;

select is(
  (
    select array_agg(t.status order by t.position)
    from public.tasks as t
    where t.id in (
      current_setting('test.task_active')::uuid,
      current_setting('test.task_archived')::uuid
    )
  ),
  array['todo', 'todo'],
  'moved Tasks land in the first remaining column'
);

select ok(
  (
    select t.archived_at is not null
    from public.tasks as t
    where t.id = current_setting('test.task_archived')::uuid
  ),
  'the archived Task stays archived'
);

select ok(
  not exists (
    select 1
    from public.board_columns as bc
    where bc.board_id = current_setting('test.board')::uuid
      and bc.id = 'in_review'
  ),
  'the column is deleted'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select is(
  public.delete_board_column(
    current_setting('test.board')::uuid,
    'in_progress',
    'done'
  ),
  1,
  'with a target, the column''s Tasks are moved there'
);

reset role;

select is(
  (
    select t.status
    from public.tasks as t
    where t.id = current_setting('test.task_other')::uuid
  ),
  'done',
  'the Task is in the chosen column'
);

select throws_ok(
  format(
    'delete from public.board_columns where board_id = %L and id = %L',
    current_setting('test.board'),
    'todo'
  ),
  '23503',
  null,
  'a column that still holds Tasks cannot be deleted directly'
);

select * from finish();
rollback;
