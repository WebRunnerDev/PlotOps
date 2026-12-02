-- BUG-168: the keys that place a row under its parent cannot change, even for
-- a caller who manages both the old and the new parent.
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

select set_config('test.owner', 'c1681111-1111-1111-1111-111111111111', true);
select set_config('test.outsider', 'c1682222-2222-2222-2222-222222222222', true);
select set_config('test.team_a', 'c1683333-3333-3333-3333-333333333331', true);
select set_config('test.team_b', 'c1683333-3333-3333-3333-333333333332', true);
select set_config('test.outsider_team', 'c1683333-3333-3333-3333-333333333333', true);
select set_config('test.project_1', 'c1684444-4444-4444-4444-444444444441', true);
select set_config('test.project_2', 'c1684444-4444-4444-4444-444444444442', true);
select set_config('test.sprint', 'c1685555-5555-5555-5555-555555555555', true);
select set_config('test.label', 'c1686666-6666-6666-6666-666666666666', true);
select set_config('test.comment', 'c1687777-7777-7777-7777-777777777777', true);
select set_config('test.invite', 'c1688888-8888-8888-8888-888888888888', true);
select set_config('test.field', 'c1689999-9999-9999-9999-999999999991', true);
select set_config('test.field_2', 'c1689999-9999-9999-9999-999999999992', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner-168@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.outsider')::uuid, 'authenticated', 'authenticated', 'outsider-168@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'owner-168'),
  (current_setting('test.outsider')::uuid, 'outsider-168')
on conflict (id) do nothing;

-- The owner owns Team A and Team B; the outsider owns only their own Team.
insert into public.teams (id, owner_id, name)
values
  (current_setting('test.team_a')::uuid, current_setting('test.owner')::uuid, 'Team A 168'),
  (current_setting('test.team_b')::uuid, current_setting('test.owner')::uuid, 'Team B 168'),
  (current_setting('test.outsider_team')::uuid, current_setting('test.outsider')::uuid, 'Elsewhere 168');

insert into public.projects (id, team_id, name, slug)
values
  (current_setting('test.project_1')::uuid, current_setting('test.team_a')::uuid, 'P168 one', 'p168-one'),
  (current_setting('test.project_2')::uuid, current_setting('test.team_a')::uuid, 'P168 two', 'p168-two');

select set_config(
  'test.board_1',
  (select b.id::text from public.boards as b
   where b.project_id = current_setting('test.project_1')::uuid
   order by b.position limit 1),
  true
);
select set_config(
  'test.board_2',
  (select b.id::text from public.boards as b
   where b.project_id = current_setting('test.project_2')::uuid
   order by b.position limit 1),
  true
);
select set_config(
  'test.column_1',
  (select c.id::text from public.board_columns as c
   where c.board_id = current_setting('test.board_1')::uuid
   order by c.position limit 1),
  true
);

insert into public.sprints (id, board_id, project_id, name, state)
values (
  current_setting('test.sprint')::uuid,
  current_setting('test.board_1')::uuid,
  current_setting('test.project_1')::uuid,
  'Sprint 168',
  'draft'
);

insert into public.labels (id, project_id, name, color)
values (current_setting('test.label')::uuid, current_setting('test.project_1')::uuid, 'label-168', 'blue');

insert into public.custom_field_definitions (id, project_id, name, applies_to)
values
  (current_setting('test.field')::uuid, current_setting('test.project_1')::uuid, 'Field 168', array['task']::public.task_type[]),
  (current_setting('test.field_2')::uuid, current_setting('test.project_1')::uuid, 'Field 168 b', array['task']::public.task_type[]);

insert into public.team_invites (id, team_id, email, role, token, status, invited_by)
values (
  current_setting('test.invite')::uuid,
  current_setting('test.team_a')::uuid,
  'invitee-168@test.com',
  'contributor',
  'token-168',
  'pending',
  current_setting('test.owner')::uuid
);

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

select pg_temp.as_user(current_setting('test.owner')::uuid);

select set_config(
  'test.task_1',
  public.create_task(current_setting('test.board_1')::uuid, 'Task one')::text,
  true
);
select set_config(
  'test.task_2',
  public.create_task(current_setting('test.board_2')::uuid, 'Task two')::text,
  true
);

insert into public.task_comments (id, task_id, project_id, author_id, body)
values (
  current_setting('test.comment')::uuid,
  current_setting('test.task_1')::uuid,
  current_setting('test.project_1')::uuid,
  current_setting('test.owner')::uuid,
  '<p>hi</p>'
);

insert into public.task_custom_field_values (task_id, field_id, value)
values (current_setting('test.task_1')::uuid, current_setting('test.field')::uuid, 'v1');

select pg_temp.as_admin();

insert into public.notifications (recipient_id, project_id, task_id, kind, task_key, task_title)
values (
  current_setting('test.owner')::uuid,
  current_setting('test.project_1')::uuid,
  current_setting('test.task_1')::uuid,
  'comment',
  'K-1',
  'Task one'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

-- ---------------------------------------------------------------------------
-- projects.team_id: the reported path
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.projects set team_id = %L where id = %L$$,
    current_setting('test.team_b'), current_setting('test.project_1')
  ),
  '42501',
  'projects.team_id cannot be changed',
  'an Owner of both Teams cannot move a Project into the other Team'
);

select lives_ok(
  format(
    $$update public.projects set name = 'Renamed 168', team_id = %L where id = %L$$,
    current_setting('test.team_a'), current_setting('test.project_1')
  ),
  'a Project rename that sends the same team_id still works'
);

select pg_temp.as_admin();

select throws_ok(
  format(
    $$update public.projects set team_id = %L where id = %L$$,
    current_setting('test.team_b'), current_setting('test.project_1')
  ),
  '42501',
  'projects.team_id cannot be changed',
  'the guard also applies to security definer code'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

-- ---------------------------------------------------------------------------
-- Boards, Board columns, Sprints, Custom field definitions
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.boards set project_id = %L where id = %L$$,
    current_setting('test.project_2'), current_setting('test.board_1')
  ),
  '42501',
  'boards.project_id cannot be changed',
  'a Board cannot move to another Project'
);

select throws_ok(
  format(
    $$update public.board_columns set board_id = %L where id = %L$$,
    current_setting('test.board_2'), current_setting('test.column_1')
  ),
  '42501',
  'board_columns.board_id cannot be changed',
  'a Board column cannot move to another Board'
);

select throws_ok(
  format(
    $$update public.board_columns set project_id = %L where id = %L$$,
    current_setting('test.project_2'), current_setting('test.column_1')
  ),
  '42501',
  'board_columns.project_id cannot be changed',
  'a Board column cannot point at another Project'
);

select lives_ok(
  format(
    $$update public.board_columns set name = 'Renamed col' where id = %L$$,
    current_setting('test.column_1')
  ),
  'a Board column can still be renamed'
);

select throws_ok(
  format(
    $$update public.sprints set board_id = %L where id = %L$$,
    current_setting('test.board_2'), current_setting('test.sprint')
  ),
  '42501',
  'permission denied for table sprints',
  'a client cannot rewrite sprints.board_id (#442 DB-10: no UPDATE grant on it)'
);

-- The trigger still covers security definer code, which the grant does not.
select pg_temp.as_admin();

select throws_ok(
  format(
    $$update public.sprints set board_id = %L where id = %L$$,
    current_setting('test.board_2'), current_setting('test.sprint')
  ),
  '42501',
  'sprints.board_id cannot be changed',
  'a Sprint cannot move to another Board'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format(
    $$update public.sprints set name = 'Sprint renamed' where id = %L$$,
    current_setting('test.sprint')
  ),
  'a Sprint can still be renamed'
);

select throws_ok(
  format(
    $$update public.custom_field_definitions set project_id = %L where id = %L$$,
    current_setting('test.project_2'), current_setting('test.field')
  ),
  '42501',
  'custom_field_definitions.project_id cannot be changed',
  'a Custom field definition cannot move to another Project'
);

-- ---------------------------------------------------------------------------
-- Comments, Watchers, Custom field values
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.task_comments set task_id = %L, project_id = %L where id = %L$$,
    current_setting('test.task_2'), current_setting('test.project_2'), current_setting('test.comment')
  ),
  '42501',
  'task_comments.task_id cannot be changed',
  'a Comment cannot move to another Task'
);

select lives_ok(
  format(
    $$update public.task_comments set body = '<p>edited</p>' where id = %L$$,
    current_setting('test.comment')
  ),
  'a Comment can still be edited'
);

select lives_ok(
  format(
    $$insert into public.task_watchers (task_id, project_id, user_id)
      values (%L, %L, %L)
      on conflict (task_id, user_id) do update
      set task_id = excluded.task_id, project_id = excluded.project_id, user_id = excluded.user_id$$,
    current_setting('test.task_1'), current_setting('test.project_1'), current_setting('test.owner')
  ),
  'a whole-row Watch upsert with the same keys still works'
);

select throws_ok(
  format(
    $$update public.task_watchers set task_id = %L, project_id = %L
      where task_id = %L and user_id = %L$$,
    current_setting('test.task_2'), current_setting('test.project_2'),
    current_setting('test.task_1'), current_setting('test.owner')
  ),
  '42501',
  'task_watchers.task_id cannot be changed',
  'a Watch cannot move to another Task'
);

select lives_ok(
  format(
    $$insert into public.task_custom_field_values (task_id, field_id, value)
      values (%L, %L, 'v2')
      on conflict (task_id, field_id) do update
      set task_id = excluded.task_id, field_id = excluded.field_id, value = excluded.value$$,
    current_setting('test.task_1'), current_setting('test.field')
  ),
  'a whole-row Custom field value upsert with the same keys still works'
);

select throws_ok(
  format(
    $$update public.task_custom_field_values set field_id = %L
      where task_id = %L and field_id = %L$$,
    current_setting('test.field_2'), current_setting('test.task_1'), current_setting('test.field')
  ),
  '42501',
  'task_custom_field_values.field_id cannot be changed',
  'a Custom field value cannot move to another field'
);

-- ---------------------------------------------------------------------------
-- Notifications, Invites
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.notifications set task_id = %L, project_id = %L
      where recipient_id = %L$$,
    current_setting('test.task_2'), current_setting('test.project_2'), current_setting('test.owner')
  ),
  '42501',
  'notifications.project_id cannot be changed',
  'a recipient cannot repoint a Notification'
);

select lives_ok(
  format(
    $$update public.notifications set read_at = now() where recipient_id = %L$$,
    current_setting('test.owner')
  ),
  'a recipient can still mark a Notification read'
);

select throws_ok(
  format(
    $$update public.team_invites set team_id = %L where id = %L$$,
    current_setting('test.team_b'), current_setting('test.invite')
  ),
  '42501',
  'team_invites.team_id cannot be changed',
  'an Invite cannot move to another Team'
);

-- ---------------------------------------------------------------------------
-- Labels: only move_project_label moves a Label
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.labels set project_id = %L where id = %L$$,
    current_setting('test.project_2'), current_setting('test.label')
  ),
  '42501',
  'permission denied for table labels',
  'a client cannot rewrite labels.project_id'
);

select lives_ok(
  format(
    $$update public.labels set name = 'label-168-renamed', color = 'red' where id = %L$$,
    current_setting('test.label')
  ),
  'a Label can still be renamed and recolored'
);

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select throws_ok(
  format(
    $$select public.move_project_label(%L, %L)$$,
    current_setting('test.label'), current_setting('test.project_2')
  ),
  'P0002',
  'Label not found',
  'a user outside the Team does not see the Label to move'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format(
    $$select public.move_project_label(%L, %L)$$,
    current_setting('test.label'), current_setting('test.project_2')
  ),
  'the Owner moves a Label with move_project_label'
);

select is(
  (select l.project_id::text from public.labels as l where l.id = current_setting('test.label')::uuid),
  current_setting('test.project_2'),
  'the Label now belongs to the target Project'
);

-- ---------------------------------------------------------------------------
-- Keys derived by a before trigger are guarded through their source key
-- ---------------------------------------------------------------------------

select has_trigger('public', 'board_repositories', 'board_repositories_keys_immutable',
  'board_repositories keeps its Board and Repository');
select has_trigger('public', 'task_git_links', 'task_git_links_keys_immutable',
  'task_git_links keeps its Task and Repository');

select * from finish();
rollback;
