-- Activity rows and Notification fan-out are written by the database (ADR 0039, #422):
-- every write path (app, MCP RPCs, GitHub webhook) gets them, the client none.
begin;
create extension if not exists pgtap with schema extensions;

select plan(52);

select set_config('test.owner', 'b1111111-1111-1111-1111-111111111111', true);
select set_config('test.manager', 'b2222222-2222-2222-2222-222222222222', true);
select set_config('test.contributor', 'b3333333-3333-3333-3333-333333333333', true);
select set_config('test.viewer', 'b4444444-4444-4444-4444-444444444444', true);
select set_config('test.outsider', 'b5555555-5555-5555-5555-555555555555', true);
select set_config('test.team', 'b6666666-6666-6666-6666-666666666666', true);
select set_config('test.project', 'b7777777-7777-7777-7777-777777777777', true);
select set_config('test.board2', 'b8888888-8888-8888-8888-888888888888', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner-fanout@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.manager')::uuid, 'authenticated', 'authenticated', 'manager-fanout@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.contributor')::uuid, 'authenticated', 'authenticated', 'contributor-fanout@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.viewer')::uuid, 'authenticated', 'authenticated', 'viewer-fanout@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.outsider')::uuid, 'authenticated', 'authenticated', 'outsider-fanout@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username, first_name, last_name)
values
  (current_setting('test.owner')::uuid, 'owner-fanout', null, null),
  (current_setting('test.manager')::uuid, 'manager-fanout', 'Mia', 'Manager'),
  (current_setting('test.contributor')::uuid, 'contributor-fanout', 'Cy', null),
  (current_setting('test.viewer')::uuid, 'viewer-fanout', null, null),
  (current_setting('test.outsider')::uuid, 'outsider-fanout', null, null)
on conflict (id) do nothing;

-- Profiles may already exist (auth trigger): set the display names explicitly.
update public.profiles set first_name = 'Mia', last_name = 'Manager'
where id = current_setting('test.manager')::uuid;
update public.profiles set first_name = 'Cy', last_name = null
where id = current_setting('test.contributor')::uuid;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Fanout Team')
on conflict (id) do nothing;

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.manager')::uuid, 'manager'),
  (current_setting('test.team')::uuid, current_setting('test.contributor')::uuid, 'contributor'),
  (current_setting('test.team')::uuid, current_setting('test.viewer')::uuid, 'viewer')
on conflict do nothing;

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Fanout',
  'fanout-activity'
)
on conflict (id) do nothing;

select set_config(
  'test.board',
  (
    select b.id::text
    from public.boards as b
    where b.project_id = current_setting('test.project')::uuid
    order by b.position
    limit 1
  ),
  true
);

update public.boards
set auto_assign_to_creator = false
where id = current_setting('test.board')::uuid;

insert into public.boards (id, project_id, name, position)
values (current_setting('test.board2')::uuid, current_setting('test.project')::uuid, 'Ops', 1);

insert into public.board_columns (id, board_id, project_id, name, position, is_done)
values
  ('backlog', current_setting('test.board2')::uuid, current_setting('test.project')::uuid, 'Backlog', 0, false),
  ('shipped', current_setting('test.board2')::uuid, current_setting('test.project')::uuid, 'Shipped', 1, true)
on conflict do nothing;

insert into public.labels (id, project_id, name, color)
values
  ('b9999999-0000-0000-0000-000000000001', current_setting('test.project')::uuid, 'api', 'blue'),
  ('b9999999-0000-0000-0000-000000000002', current_setting('test.project')::uuid, 'bug', 'red');

create or replace function pg_temp.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.as_admin()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role postgres';
end;
$$;

-- Notifications of one kind for one recipient on one Task.
create or replace function pg_temp.notes(p_recipient text, p_kind text, p_task text)
returns bigint
language sql
as $$
  select count(*)
  from public.notifications as n
  where n.recipient_id = current_setting(p_recipient)::uuid
    and n.kind = p_kind
    and n.task_id = current_setting(p_task)::uuid;
$$;

-- Activity `changes` fields of the Task's newest row.
create or replace function pg_temp.last_fields(p_task text)
returns text[]
language sql
as $$
  select array(
    select c ->> 'field'
    from jsonb_array_elements(
      (
        select a.metadata -> 'changes'
        from public.activity_log as a
        where a.task_id = current_setting(p_task)::uuid
        order by a.created_at desc, a.id desc
        limit 1
      )
    ) as c
  );
$$;

create or replace function pg_temp.activity_rows(p_task text)
returns bigint
language sql
as $$
  select count(*) from public.activity_log as a
  where a.task_id = current_setting(p_task)::uuid;
$$;

-- ---------------------------------------------------------------------------
-- create_task (MCP): created already assigned → always-on `assignment`
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select set_config(
  'test.task',
  public.create_task(
    current_setting('test.board')::uuid,
    'Ship it',
    jsonb_build_object('assignee_id', current_setting('test.contributor'))
  )::text,
  true
);

select pg_temp.as_admin();
select is(pg_temp.notes('test.contributor', 'assignment', 'test.task'), 1::bigint,
  'create_task with an Assignee notifies them (assignment)');
select is(pg_temp.notes('test.manager', 'assignment', 'test.task'), 0::bigint,
  'the creator is never notified');
select is(pg_temp.activity_rows('test.task'), 0::bigint,
  'creating a Task writes no field-change Activity');

-- The viewer Watches too (Author manager and Assignee contributor auto-enrolled).
insert into public.task_watchers (task_id, project_id, user_id)
values (current_setting('test.task')::uuid, current_setting('test.project')::uuid, current_setting('test.viewer')::uuid);

-- ---------------------------------------------------------------------------
-- change_task_status (MCP): Activity + `status_change` to Watchers
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.change_task_status(current_setting('test.task')::uuid, 'in_progress');

select pg_temp.as_admin();
select is(pg_temp.last_fields('test.task'), array['status'],
  'change_task_status writes a status Activity row');
select is(
  (select a.metadata -> 'changes' -> 0 from public.activity_log as a
   where a.task_id = current_setting('test.task')::uuid),
  '{"field":"status","from":{"id":"todo","name":"To Do"},"to":{"id":"in_progress","name":"In Progress"}}'::jsonb,
  'the status change snapshots column ids and names'
);
select is(
  (select a.user_id from public.activity_log as a
   where a.task_id = current_setting('test.task')::uuid),
  current_setting('test.manager')::uuid,
  'Activity is attributed to the actor'
);
select is(pg_temp.notes('test.contributor', 'status_change', 'test.task'), 1::bigint,
  'a Watcher gets status_change');
select is(pg_temp.notes('test.viewer', 'status_change', 'test.task'), 1::bigint,
  'a Viewer Watcher gets status_change');
select is(pg_temp.notes('test.manager', 'status_change', 'test.task'), 0::bigint,
  'the actor gets no status_change');
select is(
  (select n.metadata from public.notifications as n
   where n.kind = 'status_change' and n.recipient_id = current_setting('test.viewer')::uuid),
  '{"from":{"id":"todo","name":"To Do"},"to":{"id":"in_progress","name":"In Progress"},"source":"app"}'::jsonb,
  'status_change metadata matches the app shape'
);

-- ---------------------------------------------------------------------------
-- update_task_details (app + MCP): one Activity row per save, one kind each
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.update_task_details(
  current_setting('test.task')::uuid,
  '{"title":"Ship it now","priority":"high","deadline":"2026-12-24"}'::jsonb,
  array['b9999999-0000-0000-0000-000000000002'::uuid]
);

select pg_temp.as_admin();
select is(pg_temp.activity_rows('test.task'), 2::bigint,
  'a multi-field save adds one Activity row');
select is(pg_temp.last_fields('test.task'), array['title', 'priority', 'deadline', 'labels'],
  'row fields and Labels share the row');
select is(pg_temp.notes('test.viewer', 'title_change', 'test.task'), 1::bigint, 'title_change fans out');
select is(pg_temp.notes('test.viewer', 'priority_change', 'test.task'), 1::bigint, 'priority_change fans out');
select is(pg_temp.notes('test.viewer', 'deadline_change', 'test.task'), 1::bigint, 'deadline_change fans out');
select is(
  (select n.metadata from public.notifications as n
   where n.kind = 'priority_change' and n.recipient_id = current_setting('test.viewer')::uuid),
  '{"from":"medium","to":"high","source":"app"}'::jsonb,
  'priority_change carries from / to'
);

-- Same Labels again: nothing to log.
select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.replace_task_labels(
  current_setting('test.task')::uuid,
  array['b9999999-0000-0000-0000-000000000002'::uuid]
);
select pg_temp.as_admin();
select is(pg_temp.activity_rows('test.task'), 2::bigint,
  'replacing Labels with the same set logs nothing');

-- ---------------------------------------------------------------------------
-- Reassign: new Assignee `assignment`, previous one `assignee_change`, no dupes
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.update_task_details(
  current_setting('test.task')::uuid,
  jsonb_build_object('assignee_id', current_setting('test.viewer')),
  null
);

select pg_temp.as_admin();
select is(pg_temp.notes('test.viewer', 'assignment', 'test.task'), 1::bigint,
  'the new Assignee gets assignment');
select is(pg_temp.notes('test.viewer', 'assignee_change', 'test.task'), 0::bigint,
  'the new Assignee gets no Watcher assignee_change on top');
select is(pg_temp.notes('test.contributor', 'assignee_change', 'test.task'), 1::bigint,
  'the previous Assignee gets one assignee_change');
select is(
  (select n.metadata ->> 'audience' from public.notifications as n
   where n.kind = 'assignee_change' and n.recipient_id = current_setting('test.contributor')::uuid),
  'previous_assignee',
  'and it is the always-on previous_assignee row'
);
select is(
  (select a.metadata -> 'changes' -> 0 from public.activity_log as a
   where a.task_id = current_setting('test.task')::uuid
   order by a.created_at desc, a.id desc limit 1),
  jsonb_build_object(
    'field', 'assignee',
    'from', jsonb_build_object('id', current_setting('test.contributor'), 'name', 'Cy'),
    'to', jsonb_build_object('id', current_setting('test.viewer'), 'name', 'viewer-fanout')
  ),
  'the assignee change snapshots display names'
);

-- ---------------------------------------------------------------------------
-- Description Mentions (MCP update_task): `mention` replaces description_change
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.update_task_details(
  current_setting('test.task')::uuid,
  jsonb_build_object(
    'description',
    format(
      '<p>See <span data-type="mention" data-id="%s" data-label="Cy">@Cy</span>, <span data-id="%s" data-type="mention">@out</span>, <span data-type="mention" data-id="%s">@me</span></p>',
      current_setting('test.contributor'),
      current_setting('test.outsider'),
      current_setting('test.manager')
    )
  ),
  null
);

select pg_temp.as_admin();
select is(pg_temp.notes('test.contributor', 'mention', 'test.task'), 1::bigint,
  'a Mentionee gets mention');
select is(pg_temp.notes('test.contributor', 'description_change', 'test.task'), 0::bigint,
  'a Mentionee Watcher gets no description_change for the same save');
select is(pg_temp.notes('test.viewer', 'description_change', 'test.task'), 1::bigint,
  'other Watchers get description_change');
select is(pg_temp.notes('test.outsider', 'mention', 'test.task'), 0::bigint,
  'someone outside the Team is never notified');
select is(pg_temp.notes('test.manager', 'mention', 'test.task'), 0::bigint,
  'a self-Mention notifies nobody');
select is(
  (select n.metadata -> 'actor' from public.notifications as n
   where n.kind = 'mention' and n.recipient_id = current_setting('test.contributor')::uuid),
  jsonb_build_object('id', current_setting('test.manager'), 'name', 'Mia Manager'),
  'mention carries the actor'
);
select is(pg_temp.last_fields('test.task'), array['description'],
  'a description save logs a bodiless description change');

-- Edit that keeps the Mention: nobody is re-notified.
select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.update_task_details(
  current_setting('test.task')::uuid,
  jsonb_build_object(
    'description',
    format(
      '<p>Still <span data-type="mention" data-id="%s">@Cy</span></p>',
      current_setting('test.contributor')
    )
  ),
  null
);
select pg_temp.as_admin();
select is(pg_temp.notes('test.contributor', 'mention', 'test.task'), 1::bigint,
  'an unchanged Mentionee is not re-notified');

-- ---------------------------------------------------------------------------
-- Comments (MCP add_task_comment): `comment` + `mention`, edit adds new only
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.contributor')::uuid);
select set_config(
  'test.comment',
  public.add_task_comment(
    current_setting('test.task')::uuid,
    format('<p>Ping <span data-type="mention" data-id="%s">@viewer</span></p>', current_setting('test.viewer')),
    null
  )::text,
  true
);

select pg_temp.as_admin();
select is(pg_temp.notes('test.viewer', 'mention', 'test.task'), 1::bigint,
  'a Comment Mention notifies the Mentionee');
select is(pg_temp.notes('test.viewer', 'comment', 'test.task'), 0::bigint,
  'the Mentionee gets no comment for the same Comment');
select is(pg_temp.notes('test.manager', 'comment', 'test.task'), 1::bigint,
  'other Watchers get comment');
select is(pg_temp.notes('test.contributor', 'comment', 'test.task'), 0::bigint,
  'the commenter gets no comment');
select is(
  (select n.metadata ->> 'commentId' from public.notifications as n
   where n.kind = 'mention' and n.recipient_id = current_setting('test.viewer')::uuid
     and n.metadata ->> 'source' = 'comment'),
  current_setting('test.comment'),
  'a Comment Mention targets the Comment'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);
update public.task_comments
set body = format(
  '<p>Ping <span data-type="mention" data-id="%s">@viewer</span> <span data-type="mention" data-id="%s">@owner</span></p>',
  current_setting('test.viewer'),
  current_setting('test.owner')
)
where id = current_setting('test.comment')::uuid;

select pg_temp.as_admin();
select is(pg_temp.notes('test.owner', 'mention', 'test.task'), 1::bigint,
  'a Comment edit notifies a newly added Mentionee');
select is(pg_temp.notes('test.viewer', 'mention', 'test.task'), 1::bigint,
  'a Comment edit does not re-notify kept Mentionees');
select is(pg_temp.notes('test.manager', 'comment', 'test.task'), 1::bigint,
  'a Comment edit creates no comment Notification');

-- ---------------------------------------------------------------------------
-- Board move: one `board_move` with the remapped column, no status_change
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
update public.tasks
set board_id = current_setting('test.board2')::uuid, status = 'backlog', sprint_id = null
where id = current_setting('test.task')::uuid;

select pg_temp.as_admin();
select is(pg_temp.last_fields('test.task'), array['status', 'board'],
  'a Board move logs status and Board');
select is(pg_temp.notes('test.viewer', 'board_move', 'test.task'), 1::bigint,
  'a Board move sends board_move');
select is(pg_temp.notes('test.viewer', 'status_change', 'test.task'), 1::bigint,
  'and no extra status_change');
select is(
  (select n.metadata -> 'toStatus' from public.notifications as n
   where n.kind = 'board_move' and n.recipient_id = current_setting('test.viewer')::uuid),
  '{"id":"backlog","name":"Backlog"}'::jsonb,
  'board_move carries the remapped column'
);

-- ---------------------------------------------------------------------------
-- Subtask created / closed → Parent's Watchers
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select set_config(
  'test.subtask',
  public.create_subtask(current_setting('test.task')::uuid, 'Child', null, null)::text,
  true
);

select pg_temp.as_admin();
select is(
  (select count(*) from public.notifications as n
   where n.kind = 'subtask_change' and n.task_id = current_setting('test.task')::uuid
     and n.recipient_id = current_setting('test.viewer')::uuid
     and n.metadata ->> 'action' = 'created'),
  1::bigint,
  'creating a Subtask notifies the Parent''s Watchers'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.change_task_status(current_setting('test.subtask')::uuid, 'shipped');

select pg_temp.as_admin();
select is(
  (select count(*) from public.notifications as n
   where n.kind = 'subtask_change' and n.task_id = current_setting('test.task')::uuid
     and n.recipient_id = current_setting('test.viewer')::uuid
     and n.metadata ->> 'action' = 'closed'),
  1::bigint,
  'a Subtask entering Done notifies the Parent''s Watchers'
);

-- ---------------------------------------------------------------------------
-- GitHub webhook (service role): source github_webhook, Watchers incl. everyone
-- ---------------------------------------------------------------------------

-- The trigger reads the JWT role; the table grants of the local stack differ.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.tasks set status = 'shipped' where id = current_setting('test.task')::uuid;

select pg_temp.as_admin();
select is(
  (select a.metadata ->> 'source' from public.activity_log as a
   where a.task_id = current_setting('test.task')::uuid and a.user_id is null),
  'github_webhook',
  'a webhook move is logged as github_webhook without a user'
);
select is(
  (select count(*) from public.notifications as n
   where n.kind = 'status_change' and n.task_id = current_setting('test.task')::uuid
     and n.recipient_id = current_setting('test.manager')::uuid
     and n.metadata ->> 'source' = 'github_webhook'),
  1::bigint,
  'a webhook move notifies every Watcher with source github_webhook'
);

-- ---------------------------------------------------------------------------
-- Maintenance writes (no user, no service role) stay silent
-- ---------------------------------------------------------------------------

select set_config('test.rows_before', pg_temp.activity_rows('test.task')::text, true);
update public.tasks set title = 'Renamed by a migration' where id = current_setting('test.task')::uuid;
select is(pg_temp.activity_rows('test.task'), current_setting('test.rows_before')::bigint,
  'a write without a user or service role logs nothing');
select is(pg_temp.notes('test.viewer', 'title_change', 'test.task'), 1::bigint,
  'and notifies nobody');

-- ---------------------------------------------------------------------------
-- Restore from archive: one archived true → false change
-- ---------------------------------------------------------------------------

update public.tasks set parent_id = null where id = current_setting('test.subtask')::uuid;
select pg_temp.as_user(current_setting('test.manager')::uuid);
select public.archive_tasks(array[current_setting('test.task')::uuid]);
update public.tasks set archived_at = null where id = current_setting('test.task')::uuid;

select pg_temp.as_admin();
select is(
  (select a.metadata -> 'changes' from public.activity_log as a
   where a.task_id = current_setting('test.task')::uuid
   order by a.created_at desc, a.action desc limit 1),
  '[{"field":"archived","from":true,"to":false}]'::jsonb,
  'restoring logs archived true → false'
);

-- ---------------------------------------------------------------------------
-- The fan-out is not an API
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select throws_ok(
  format(
    $$select public.fan_out_task_notifications(%L::uuid, '[]'::jsonb)$$,
    current_setting('test.task')
  ),
  '42501',
  null,
  'a client cannot call the fan-out directly'
);

select pg_temp.as_admin();
select ok(
  not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in (
        'create_task_notifications',
        'create_notifications_for_watchers',
        'create_notifications_for_status_change',
        'create_notifications_for_assignment_change',
        'create_notifications_for_author_change',
        'create_notifications_for_mentions'
      )
  ),
  'the client fan-out RPCs are gone'
);

-- ---------------------------------------------------------------------------
-- An Assignee who clears themselves: the always-on previous_assignee row is
-- for someone else's change
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select set_config(
  'test.task_self_cleared',
  public.create_task(
    current_setting('test.board')::uuid,
    'Assigned to its author',
    jsonb_build_object('assignee_id', current_setting('test.manager'))
  )::text,
  true
);
select public.update_task_details(
  current_setting('test.task_self_cleared')::uuid,
  '{"assignee_id":null}'::jsonb,
  null
);

select pg_temp.as_admin();
select is(
  pg_temp.notes('test.manager', 'assignee_change', 'test.task_self_cleared'),
  0::bigint,
  'an Assignee who clears themselves gets no assignee_change'
);

select * from finish();
rollback;
