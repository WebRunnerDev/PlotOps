-- BUG-181: security definer functions refuse a user outside the Team.
-- The Role helpers answered NULL for that user until TASK-182, and
-- `if not NULL` did not raise:
-- they could confirm their own claim of an Invite, and write Activity into any
-- Task.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

select set_config('test.owner', 'b1811111-1111-1111-1111-111111111111', true);
select set_config('test.contributor', 'b1812222-2222-2222-2222-222222222222', true);
select set_config('test.outsider', 'b1813333-3333-3333-3333-333333333333', true);
select set_config('test.team', 'b1814444-4444-4444-4444-444444444444', true);
select set_config('test.project', 'b1815555-5555-5555-5555-555555555555', true);
select set_config('test.invite', 'b1816666-6666-6666-6666-666666666666', true);
select set_config('test.task', 'b1817777-7777-7777-7777-777777777777', true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  u.id, 'authenticated', 'authenticated', u.email,
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
from (
  values
    (current_setting('test.owner')::uuid, 'bug181-owner@test.com'),
    (current_setting('test.contributor')::uuid, 'bug181-contributor@test.com'),
    (current_setting('test.outsider')::uuid, 'bug181-outsider@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'bug181-owner'),
  (current_setting('test.contributor')::uuid, 'bug181-contributor'),
  (current_setting('test.outsider')::uuid, 'bug181-outsider')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'BUG-181 Team'
);

insert into public.team_members (team_id, user_id, role)
values (
  current_setting('test.team')::uuid,
  current_setting('test.contributor')::uuid,
  'contributor'
);

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'BUG-181 Fixture',
  'bug181-fixture'
);

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select
  current_setting('test.task')::uuid, b.project_id, b.id, 'BUG-181 Task', 'todo', 0,
  current_setting('test.owner')::uuid, 'task'
from public.boards as b
where b.project_id = current_setting('test.project')::uuid
limit 1;

-- An email Invite addressed to someone else; the outsider got hold of its link.
insert into public.team_invites (id, team_id, email, role, token, status, invited_by)
values (
  current_setting('test.invite')::uuid,
  current_setting('test.team')::uuid,
  'bug181-invitee@test.com',
  'manager',
  'bug181-token',
  'pending',
  current_setting('test.owner')::uuid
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

select pg_temp.as_user(current_setting('test.outsider')::uuid);

-- ---------------------------------------------------------------------------
-- The outsider cannot confirm their own claim
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select public.claim_team_invite('bug181-token')$$,
  'A signed-in user can claim an email Invite addressed to someone else'
);

select throws_ok(
  format(
    'select public.confirm_team_invite(%L::uuid, %L::uuid)',
    current_setting('test.invite'),
    current_setting('test.outsider')
  ),
  'P0001',
  'Only Admin+ can confirm invites',
  'The claimer cannot confirm their own claim'
);

set local role postgres;

select is(
  (
    select count(*)::integer from public.team_members
    where team_id = current_setting('test.team')::uuid
      and user_id = current_setting('test.outsider')::uuid
  ),
  0,
  'The claimer did not join the Team'
);

select is(
  (select status from public.team_invites where id = current_setting('test.invite')::uuid),
  'pending',
  'The Invite is still pending'
);

-- ---------------------------------------------------------------------------
-- The outsider cannot write Activity into the Team's Task
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select lives_ok(
  format(
    $$select public.record_task_activity(%L::uuid, '[{"field":"title","from":"BUG-181 Task","to":"Forged"}]'::jsonb)$$,
    current_setting('test.task')
  ),
  'record_task_activity returns without error for a user outside the Team'
);

set local role postgres;

select is(
  (
    select count(*)::integer from public.activity_log
    where task_id = current_setting('test.task')::uuid
      and user_id = current_setting('test.outsider')::uuid
  ),
  0,
  'A user outside the Team writes no Activity into the Task'
);

-- A Member who can edit Tasks still gets Activity recorded.
select pg_temp.as_user(current_setting('test.contributor')::uuid);

select lives_ok(
  format(
    $$update public.tasks set title = 'Renamed by Contributor' where id = %L::uuid$$,
    current_setting('test.task')
  ),
  'A Contributor can rename the Task'
);

set local role postgres;

select is(
  (
    select count(*)::integer from public.activity_log
    where task_id = current_setting('test.task')::uuid
      and user_id = current_setting('test.contributor')::uuid
      and action = 'task_updated'
  ),
  1,
  'The Contributor''s edit is recorded as Activity'
);

-- ---------------------------------------------------------------------------
-- The Owner can still confirm the claim
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  format(
    'select public.confirm_team_invite(%L::uuid, %L::uuid)',
    current_setting('test.invite'),
    current_setting('test.outsider')
  ),
  'The Owner can still confirm the claim'
);

select is(
  (
    select role from public.team_members
    where team_id = current_setting('test.team')::uuid
      and user_id = current_setting('test.outsider')::uuid
  ),
  'manager'::public.project_member_role,
  'After the Owner confirms, the claimer joins with the Invite''s Role'
);

select * from finish();
rollback;
