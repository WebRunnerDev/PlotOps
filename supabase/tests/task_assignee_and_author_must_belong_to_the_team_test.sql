-- BUG-171: an Assignee or Author must be the Team Owner or a Member, and
-- Watcher fan-out reaches only the Team Owner and current Members.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

select set_config('test.owner', 'c1711111-1111-1111-1111-111111111111', true);
select set_config('test.manager', 'c1712222-2222-2222-2222-222222222222', true);
select set_config('test.contributor', 'c1713333-3333-3333-3333-333333333333', true);
select set_config('test.leaver', 'c1714444-4444-4444-4444-444444444444', true);
select set_config('test.outsider', 'c1715555-5555-5555-5555-555555555555', true);
select set_config('test.team', 'c1716666-6666-6666-6666-666666666666', true);
select set_config('test.project', 'c1717777-7777-7777-7777-777777777777', true);
select set_config('test.raw_task', 'c1718888-8888-8888-8888-888888888888', true);
select set_config('test.other_team', 'c1719999-9999-9999-9999-999999999991', true);
select set_config('test.other_project', 'c1719999-9999-9999-9999-999999999992', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner-171@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.manager')::uuid, 'authenticated', 'authenticated', 'manager-171@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.contributor')::uuid, 'authenticated', 'authenticated', 'contributor-171@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.leaver')::uuid, 'authenticated', 'authenticated', 'leaver-171@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.outsider')::uuid, 'authenticated', 'authenticated', 'outsider-171@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'owner-171'),
  (current_setting('test.manager')::uuid, 'manager-171'),
  (current_setting('test.contributor')::uuid, 'contributor-171'),
  (current_setting('test.leaver')::uuid, 'leaver-171'),
  (current_setting('test.outsider')::uuid, 'outsider-171')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Team 171');

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.manager')::uuid, 'manager'),
  (current_setting('test.team')::uuid, current_setting('test.contributor')::uuid, 'contributor'),
  (current_setting('test.team')::uuid, current_setting('test.leaver')::uuid, 'contributor');

insert into public.projects (id, team_id, name, slug)
values (current_setting('test.project')::uuid, current_setting('test.team')::uuid, 'P171', 'p171');

-- The outsider's own Team and Project: they are the Owner there only.
insert into public.teams (id, owner_id, name)
values (current_setting('test.other_team')::uuid, current_setting('test.outsider')::uuid, 'Elsewhere');

insert into public.projects (id, team_id, name, slug)
values (current_setting('test.other_project')::uuid, current_setting('test.other_team')::uuid, 'Elsewhere', 'elsewhere-171');

select set_config(
  'test.board',
  (
    select b.id::text from public.boards as b
    where b.project_id = current_setting('test.project')::uuid
    order by b.position limit 1
  ),
  true
);

update public.boards
set auto_assign_to_creator = false
where id = current_setting('test.board')::uuid;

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

-- A Task whose Assignee and Author will leave the Team.
select pg_temp.as_user(current_setting('test.manager')::uuid);
select set_config(
  'test.task',
  public.create_task(
    current_setting('test.board')::uuid,
    'Guarded',
    jsonb_build_object('assignee_id', current_setting('test.leaver'))
  )::text,
  true
);

-- ---------------------------------------------------------------------------
-- A user outside the Team cannot be set as Assignee or Author
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$select public.update_task_details(%L::uuid, jsonb_build_object('assignee_id', %L), null)$$,
    current_setting('test.task'), current_setting('test.outsider')
  ),
  '23514',
  'Assignee must be the Team Owner or a Member',
  'update_task_details rejects an outsider Assignee'
);

select throws_ok(
  format(
    $$select public.update_task_details(%L::uuid, jsonb_build_object('author_id', %L), null)$$,
    current_setting('test.task'), current_setting('test.outsider')
  ),
  '23514',
  'Author must be the Team Owner or a Member',
  'update_task_details rejects an outsider Author'
);

select throws_ok(
  format(
    $$select public.create_task(%L::uuid, 'Leak', jsonb_build_object('assignee_id', %L))$$,
    current_setting('test.board'), current_setting('test.outsider')
  ),
  '23514',
  null,
  'create_task rejects an outsider Assignee'
);

select throws_ok(
  format(
    $$update public.tasks set assignee_id = %L::uuid where id = %L::uuid$$,
    current_setting('test.outsider'), current_setting('test.task')
  ),
  '23514',
  null,
  'a direct UPDATE cannot set an outsider Assignee'
);

select throws_ok(
  format(
    $$insert into public.tasks (id, project_id, board_id, title, status, position, author_id)
      values (%L::uuid, %L::uuid, %L::uuid, 'Leak', 'todo', 0, %L::uuid)$$,
    current_setting('test.raw_task'), current_setting('test.project'),
    current_setting('test.board'), current_setting('test.outsider')
  ),
  '23514',
  null,
  'a direct INSERT cannot set an outsider Author'
);

-- project_id comes from the board, so naming the outsider's Project does not help.
select throws_ok(
  format(
    $$insert into public.tasks (id, project_id, board_id, title, status, position, author_id)
      values (%L::uuid, %L::uuid, %L::uuid, 'Leak', 'todo', 0, %L::uuid)$$,
    current_setting('test.raw_task'), current_setting('test.other_project'),
    current_setting('test.board'), current_setting('test.outsider')
  ),
  '23514',
  null,
  'a client-supplied project_id does not bypass the check'
);

-- The guard applies to every role, not just the API.
select pg_temp.as_admin();
select throws_ok(
  format(
    $$update public.tasks set assignee_id = %L::uuid where id = %L::uuid$$,
    current_setting('test.outsider'), current_setting('test.task')
  ),
  '23514',
  null,
  'the guard also holds for postgres'
);

select is(
  (select count(*)::integer from public.task_watchers
   where user_id = current_setting('test.outsider')::uuid),
  0,
  'the outsider was never enrolled as a Watcher'
);

-- ---------------------------------------------------------------------------
-- The Owner and Members still work, and a former Member keeps the Tasks they hold
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);
select lives_ok(
  format(
    $$select public.update_task_details(%L::uuid, jsonb_build_object('author_id', %L), null)$$,
    current_setting('test.task'), current_setting('test.owner')
  ),
  'the Team Owner can be set as Author'
);

select pg_temp.as_admin();
delete from public.team_members
where team_id = current_setting('test.team')::uuid
  and user_id = current_setting('test.leaver')::uuid;

select pg_temp.as_user(current_setting('test.manager')::uuid);
select lives_ok(
  format(
    $$select public.update_task_details(%L::uuid, '{"title":"Guarded, renamed"}'::jsonb, null)$$,
    current_setting('test.task')
  ),
  'a Task whose Assignee left the Team can still be edited'
);

select is(
  (select assignee_id from public.tasks where id = current_setting('test.task')::uuid),
  current_setting('test.leaver')::uuid,
  'the former Member stays the Assignee until someone changes it'
);

select lives_ok(
  format(
    $$select public.update_task_details(%L::uuid, jsonb_build_object('assignee_id', %L), null)$$,
    current_setting('test.task'), current_setting('test.contributor')
  ),
  'reassigning to a Member works'
);

-- ---------------------------------------------------------------------------
-- Watcher fan-out skips a Watcher outside the Team
-- ---------------------------------------------------------------------------

-- A stale Watcher row (e.g. left behind before this fix) for the outsider.
select pg_temp.as_admin();
insert into public.task_watchers (task_id, project_id, user_id)
values (
  current_setting('test.task')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.outsider')::uuid
);

select pg_temp.as_user(current_setting('test.manager')::uuid);
insert into public.task_comments (task_id, project_id, author_id, body)
values (
  current_setting('test.task')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.manager')::uuid,
  '<p>Status?</p>'
);

select pg_temp.as_admin();
select is(
  (select count(*)::integer from public.notifications
   where recipient_id = current_setting('test.outsider')::uuid),
  0,
  'a Watcher outside the Team gets no Notification'
);
select is(
  (select count(*)::integer from public.notifications
   where recipient_id = current_setting('test.contributor')::uuid
     and kind = 'comment'
     and task_id = current_setting('test.task')::uuid),
  1,
  'a Member Watcher still gets the comment Notification'
);

-- ---------------------------------------------------------------------------
-- A Task cannot be moved to another Team's board (#442 DB-7)
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$update public.tasks
      set board_id = (
        select b.id from public.boards as b
        where b.project_id = %L::uuid
        order by b.position limit 1
      )
      where id = %L::uuid$$,
    current_setting('test.other_project'), current_setting('test.task')
  ),
  '23514',
  'A Task can move only to a Board of its own Project',
  'a Task cannot move to another Team''s board, so its people stay in the Team'
);

select * from finish();
rollback;
