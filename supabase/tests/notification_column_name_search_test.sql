-- TASK-303: the Notification search finds a default column by the Russian name
-- the app shows for it, under the app's own rule (columnDisplayName): the
-- default id and the unchanged default English name, in the two Kinds that show
-- columns.
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

select set_config('test.recipient', 'f3031111-1111-1111-1111-111111111111', true);
select set_config('test.team', 'f3032222-2222-2222-2222-222222222222', true);
select set_config('test.project', 'f3033333-3333-3333-3333-333333333333', true);
select set_config('test.task', 'f3034444-4444-4444-4444-444444444444', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('test.recipient')::uuid, 'authenticated', 'authenticated',
  'task303-recipient@test.com', crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
);

insert into public.profiles (id, username)
values (current_setting('test.recipient')::uuid, 'task303-recipient')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.recipient')::uuid, 'TASK-303 Team');

insert into public.projects (id, team_id, name, slug)
values (current_setting('test.project')::uuid, current_setting('test.team')::uuid, 'Quartz', 'task303-quartz');

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select
  current_setting('test.task')::uuid, b.project_id, b.id, 'Fixture', 'todo', 0,
  current_setting('test.recipient')::uuid, 'task'
from public.boards as b
where b.project_id = current_setting('test.project')::uuid
limit 1;

-- Writes one Notification in place of the last one, searches it as its
-- recipient and says whether the text finds it.
create or replace function pg_temp.finds(q text, notification_kind text, notification_metadata jsonb)
returns boolean
language plpgsql
as $$
declare
  found_it boolean;
begin
  delete from public.notifications
  where recipient_id = current_setting('test.recipient')::uuid;

  insert into public.notifications (
    recipient_id, project_id, task_id, kind, task_key, task_title, metadata
  )
  values (
    current_setting('test.recipient')::uuid,
    current_setting('test.project')::uuid,
    current_setting('test.task')::uuid,
    notification_kind, 'QRZ-1', 'Alpha', notification_metadata
  );

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('test.recipient'), 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';
  select exists (select 1 from public.list_notifications_for_recipient(q)) into found_it;
  execute 'set local role postgres';
  return found_it;
end;
$$;

-- ---------------------------------------------------------------------------
-- Default columns under their default names
-- ---------------------------------------------------------------------------

select ok(
  pg_temp.finds('Готово', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"done","name":"Done"}}'),
  '«Готово» finds a status change to the default Done column'
);

select ok(
  pg_temp.finds('К выполнению', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"todo","name":"To Do"}}'),
  '«К выполнению» finds a status change to the default To Do column'
);

select ok(
  pg_temp.finds('В работе', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"in_progress","name":"In Progress"}}'),
  '«В работе» finds a status change to the default In Progress column'
);

select ok(
  pg_temp.finds('На ревью', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"in_review","name":"In Review"}}'),
  '«На ревью» finds a status change to the default In Review column'
);

select ok(
  pg_temp.finds('Готово', 'status_change',
    '{"from":{"id":"done","name":"Done"},"to":{"id":"qa","name":"QA"}}'),
  '«Готово» finds a status change from the default Done column'
);

select ok(
  pg_temp.finds('Готово', 'board_move',
    '{"fromBoard":{"id":"b1","name":"One"},"toBoard":{"id":"b2","name":"Two"},"fromStatus":{"id":"qa","name":"QA"},"toStatus":{"id":"done","name":"Done"}}'),
  '«Готово» finds a Board move to the default Done column'
);

select ok(
  pg_temp.finds('Готово', 'board_move',
    '{"fromBoard":{"id":"b1","name":"One"},"toBoard":{"id":"b2","name":"Two"},"fromStatus":{"id":"done","name":"Done"},"toStatus":{"id":"qa","name":"QA"}}'),
  '«Готово» finds a Board move from the default Done column'
);

-- ---------------------------------------------------------------------------
-- Columns the app shows under their stored name
-- ---------------------------------------------------------------------------

select ok(
  not pg_temp.finds('Готово', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"done","name":"Merged"}}'),
  '«Готово» does not find a status change to a renamed Done column'
);

select ok(
  not pg_temp.finds('Готово', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"done","name":"done"}}'),
  '«Готово» does not find a Done column renamed only in letter case'
);

select ok(
  not pg_temp.finds('К выполнению', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"todo","name":"To Do "}}'),
  '«К выполнению» does not find a To Do column renamed only by a trailing space'
);

select ok(
  not pg_temp.finds('Готово', 'board_move',
    '{"fromBoard":{"id":"b1","name":"One"},"toBoard":{"id":"b2","name":"Two"},"fromStatus":{"id":"qa","name":"QA"},"toStatus":{"id":"done","name":"Merged"}}'),
  '«Готово» does not find a Board move to a renamed Done column'
);

select ok(
  not pg_temp.finds('Готово', 'status_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"shipped","name":"Done"}}'),
  '«Готово» does not find a column named Done under another id'
);

select ok(
  not pg_temp.finds('Готово', 'title_change',
    '{"from":{"id":"qa","name":"QA"},"to":{"id":"done","name":"Done"}}'),
  '«Готово» does not find a Notification of a Kind that shows no column'
);

-- ---------------------------------------------------------------------------
-- Metadata of another shape: the insert goes through and nothing matches
-- ---------------------------------------------------------------------------

select ok(
  not pg_temp.finds('Готово', 'status_change', '{"from":"todo","to":"done"}'),
  'columns stored as plain strings are saved and not found by «Готово»'
);

select ok(
  not pg_temp.finds('Готово', 'status_change', '{"from":null}'),
  'a null for a column is saved and not found by «Готово»'
);

select ok(
  not pg_temp.finds('Готово', 'status_change', '{"to":["done","Done"]}'),
  'an array for a column is saved and not found by «Готово»'
);

select ok(
  not pg_temp.finds('Готово', 'status_change', '{"to":{"id":{"a":1},"name":"Done"}}'),
  'a column with an id that is not text is saved and not found by «Готово»'
);

select ok(
  not pg_temp.finds('Готово', 'status_change', '{"to":{"id":"done","name":7}}'),
  'a column with a name that is not text is saved and not found by «Готово»'
);

select ok(
  not pg_temp.finds('Готово', 'status_change', '"done"'),
  'metadata that is a bare string is saved and not found by «Готово»'
);

select ok(
  not pg_temp.finds('Готово', 'board_move', '[]'),
  'metadata that is an array is saved and not found by «Готово»'
);

select * from finish();
rollback;
