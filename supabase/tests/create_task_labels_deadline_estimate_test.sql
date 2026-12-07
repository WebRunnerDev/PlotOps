-- #517: create_task (MCP) sets Labels, Deadline and Estimate in the same RPC,
-- so a refused value fails the call instead of leaving a half-filled Task.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select set_config('test.owner', 'd6111111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'd6444444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'd6555555-5555-5555-5555-555555555555', true);
select set_config('test.other_project', 'd6555555-5555-5555-5555-555555555556', true);
select set_config('test.label', 'd6777777-7777-7777-7777-777777777771', true);
select set_config('test.other_label', 'd6777777-7777-7777-7777-777777777772', true);
-- The Project's Label, sent twice for the duplicates case.
select set_config('test.duplicate_label', current_setting('test.label'), true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.owner')::uuid,
  'authenticated', 'authenticated', 'create-task-fields-owner@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values (current_setting('test.owner')::uuid, 'create-task-fields-owner')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Create Task Fields Team'
);

insert into public.projects (id, team_id, name, slug)
values
  (
    current_setting('test.project')::uuid,
    current_setting('test.team')::uuid,
    'Create Task Fields Fixture',
    'create-task-fields-fixture'
  ),
  (
    current_setting('test.other_project')::uuid,
    current_setting('test.team')::uuid,
    'Create Task Fields Other Project',
    'create-task-fields-other'
  );

-- The Project's default Board.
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

insert into public.labels (id, project_id, name, color)
values
  (current_setting('test.label')::uuid, current_setting('test.project')::uuid, 'ui', 'green'),
  (current_setting('test.other_label')::uuid, current_setting('test.other_project')::uuid, 'elsewhere', 'red');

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

select set_config(
  'test.created',
  public.create_task(
    current_setting('test.board')::uuid,
    'Created with Labels, Deadline and Estimate',
    jsonb_build_object(
      'label_ids', jsonb_build_array(current_setting('test.label')),
      'deadline', '2026-12-31',
      'estimate', 5
    )
  )::text,
  true
);

select results_eq(
  format(
    $$select tl.label_id from public.task_labels as tl where tl.task_id = %L::uuid$$,
    current_setting('test.created')
  ),
  format($$values (%L::uuid)$$, current_setting('test.label')),
  'create_task attaches label_ids'
);

select is(
  (select t.deadline from public.tasks as t where t.id = current_setting('test.created')::uuid),
  '2026-12-31'::date,
  'create_task sets the deadline'
);

select is(
  (select t.estimate from public.tasks as t where t.id = current_setting('test.created')::uuid),
  5,
  'create_task sets the estimate'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Off-scale Estimate', '{"estimate": 4}'::jsonb)$$,
    current_setting('test.board')
  ),
  'P0001',
  'Estimate must be one of 1, 2, 3, 5, 8, 13, 21',
  'create_task refuses an Estimate off the Fibonacci scale'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Foreign Label', %L::jsonb)$$,
    current_setting('test.board'),
    jsonb_build_object('label_ids', jsonb_build_array(current_setting('test.other_label')))
  ),
  'P0001',
  'Label id list contains unknown labels',
  'create_task fails as a whole on a Label from another Project'
);

-- '::date' alone reads 'tomorrow' as a date.
select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Bad Deadline', '{"deadline": "tomorrow"}'::jsonb)$$,
    current_setting('test.board')
  ),
  'P0001',
  'Deadline must be a date in YYYY-MM-DD form',
  'create_task fails as a whole on a deadline that is not YYYY-MM-DD'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Estimate as text', '{"estimate": "5"}'::jsonb)$$,
    current_setting('test.board')
  ),
  'P0001',
  'Estimate must be one of 1, 2, 3, 5, 8, 13, 21',
  'create_task refuses an Estimate sent as a JSON string'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Labels not a list', '{"label_ids": "x"}'::jsonb)$$,
    current_setting('test.board')
  ),
  'P0001',
  'label_ids must be an array of Label ids',
  'create_task refuses label_ids that is not an array'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Duplicate Labels', %L::jsonb)$$,
    current_setting('test.board'),
    jsonb_build_object(
      'label_ids',
      jsonb_build_array(
        current_setting('test.duplicate_label'),
        current_setting('test.duplicate_label')
      )
    )
  ),
  'P0001',
  'Label id list contains duplicates',
  'create_task fails as a whole on a duplicate Label id'
);

select * from finish();
rollback;
