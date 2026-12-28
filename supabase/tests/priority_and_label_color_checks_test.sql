-- TASK-228: tasks.priority and labels.color hold only the values the app and
-- the MCP worker offer (20261228120000_priority_and_label_color_checks.sql).
begin;
create extension if not exists pgtap with schema extensions;

select plan(19);

select set_config('test.owner', 'c2281111-0000-0000-0000-000000000001', true);
select set_config('test.team', 'c2282222-0000-0000-0000-000000000001', true);
select set_config('test.project', 'c2283333-0000-0000-0000-000000000001', true);
select set_config('test.task', 'c2284444-0000-0000-0000-000000000001', true);
select set_config('test.label', 'c2285555-0000-0000-0000-000000000001', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated',
  'value-checks-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
);

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'value-checks-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Value Checks Team');

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Value Checks Fixture',
  'value-checks-fixture'
);

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select
  current_setting('test.task')::uuid, b.project_id, b.id, 'Any Task', 'todo', 0,
  current_setting('test.owner')::uuid, 'task'
from public.boards as b
where b.project_id = current_setting('test.project')::uuid;

insert into public.labels (id, project_id, name, color)
values (
  current_setting('test.label')::uuid,
  current_setting('test.project')::uuid,
  'Any Label',
  'gray'
);

select set_config('request.jwt.claim.sub', current_setting('test.owner'), true);
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner'), 'role', 'authenticated')::text,
  true
);
set local role authenticated;

-- Priority
select lives_ok(
  format(
    'update public.tasks set priority = %L where id = %L',
    value, current_setting('test.task')
  ),
  format('Priority %s is accepted', coalesce(value, 'null'))
)
from unnest(array['low', 'medium', 'high', 'urgent', null]) as value;

select throws_ok(
  format(
    'update public.tasks set priority = %L where id = %L',
    'critical', current_setting('test.task')
  ),
  '23514',
  null,
  'an unknown Priority is refused on update'
);

select throws_ok(
  format(
    'update public.tasks set priority = %L where id = %L',
    '', current_setting('test.task')
  ),
  '23514',
  null,
  'an empty Priority is refused on update'
);

select throws_ok(
  format(
    $$insert into public.tasks (project_id, board_id, title, status, position, task_type, priority)
      select b.project_id, b.id, 'Unknown Priority', 'todo', 1, 'task', 'critical'
      from public.boards as b
      where b.project_id = %L$$,
    current_setting('test.project')
  ),
  '23514',
  null,
  'an unknown Priority is refused on insert'
);

-- Label color
select lives_ok(
  format(
    'update public.labels set color = %L where id = %L',
    value, current_setting('test.label')
  ),
  format('Label color %s is accepted', value)
)
from unnest(array[
  'red', 'orange', 'amber', 'green', 'cyan', 'blue', 'purple', 'pink', 'gray'
]) as value;

select throws_ok(
  format(
    'update public.labels set color = %L where id = %L',
    'teal', current_setting('test.label')
  ),
  '23514',
  null,
  'an unknown Label color is refused on update'
);

select throws_ok(
  format(
    'insert into public.labels (project_id, name, color) values (%L, %L, %L)',
    current_setting('test.project'), 'Unknown color', 'teal'
  ),
  '23514',
  null,
  'an unknown Label color is refused on insert'
);

select * from finish();
rollback;
