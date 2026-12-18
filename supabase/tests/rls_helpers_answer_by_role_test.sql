-- TASK-212: the Role helpers and the RLS policies built on them give every
-- Role the same answers after the rewrite to one query per helper (owner and
-- member checks written out in each, see the migration header) and
-- once-per-statement Project / Team sets. These answers are what keeps the
-- written-out copies in step.
--
-- Fixture: Team T1 (Owner, Admin, Manager, Contributor, Viewer) with Project
-- P1; an Outsider owns Team T2 with Project P2.
begin;
create extension if not exists pgtap with schema extensions;

select plan(197);

select set_config('test.owner', 'f2121111-1111-1111-1111-111111111111', true);
select set_config('test.admin', 'f2121111-1111-1111-1111-111111111112', true);
select set_config('test.manager', 'f2121111-1111-1111-1111-111111111113', true);
select set_config('test.contributor', 'f2121111-1111-1111-1111-111111111114', true);
select set_config('test.viewer', 'f2121111-1111-1111-1111-111111111115', true);
select set_config('test.outsider', 'f2121111-1111-1111-1111-111111111116', true);
select set_config('test.t1', 'f2122222-2222-2222-2222-222222222221', true);
select set_config('test.t2', 'f2122222-2222-2222-2222-222222222222', true);
select set_config('test.p1', 'f2123333-3333-3333-3333-333333333331', true);
select set_config('test.p2', 'f2123333-3333-3333-3333-333333333332', true);
select set_config('test.root', 'f2124444-4444-4444-4444-444444444441', true);
select set_config('test.p2_task', 'f2124444-4444-4444-4444-444444444442', true);
select set_config('test.n_contributor', 'f2125555-5555-5555-5555-555555555551', true);
select set_config('test.n_viewer', 'f2125555-5555-5555-5555-555555555552', true);

set local role postgres;

create temp table people (role_name text primary key, uid uuid not null, ord int not null);
insert into people values
  ('Owner', current_setting('test.owner')::uuid, 1),
  ('Admin', current_setting('test.admin')::uuid, 2),
  ('Manager', current_setting('test.manager')::uuid, 3),
  ('Contributor', current_setting('test.contributor')::uuid, 4),
  ('Viewer', current_setting('test.viewer')::uuid, 5),
  ('Outsider', current_setting('test.outsider')::uuid, 6);
grant select on people to authenticated;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  p.uid, 'authenticated', 'authenticated', 'task212-' || lower(p.role_name) || '@test.com',
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
from people as p
on conflict (id) do nothing;

insert into public.profiles (id, username)
select p.uid, 'task212-' || lower(p.role_name)
from people as p
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values
  (current_setting('test.t1')::uuid, current_setting('test.owner')::uuid, 'TASK-212 Team'),
  (current_setting('test.t2')::uuid, current_setting('test.outsider')::uuid, 'TASK-212 Other Team');

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.t1')::uuid, current_setting('test.admin')::uuid, 'admin'),
  (current_setting('test.t1')::uuid, current_setting('test.manager')::uuid, 'manager'),
  (current_setting('test.t1')::uuid, current_setting('test.contributor')::uuid, 'contributor'),
  (current_setting('test.t1')::uuid, current_setting('test.viewer')::uuid, 'viewer');

insert into public.projects (id, team_id, name, slug)
values
  (current_setting('test.p1')::uuid, current_setting('test.t1')::uuid, 'TASK-212 Project', 'task212-p1'),
  (current_setting('test.p2')::uuid, current_setting('test.t2')::uuid, 'TASK-212 Other Project', 'task212-p2');

select set_config(
  'test.board',
  (select b.id::text from public.boards as b where b.project_id = current_setting('test.p1')::uuid limit 1),
  true
);

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select v.id, v.project_id, b.id, v.title, 'todo', 0, v.author_id, 'task'
from (
  values
    (current_setting('test.root')::uuid, current_setting('test.p1')::uuid, 'Root', current_setting('test.owner')::uuid),
    (current_setting('test.p2_task')::uuid, current_setting('test.p2')::uuid, 'Other', current_setting('test.outsider')::uuid)
) as v (id, project_id, title, author_id)
join lateral (select id from public.boards where project_id = v.project_id limit 1) as b on true;

insert into public.notifications (id, recipient_id, project_id, task_id, kind, task_key, task_title)
values
  (current_setting('test.n_contributor')::uuid, current_setting('test.contributor')::uuid,
   current_setting('test.p1')::uuid, current_setting('test.root')::uuid, 'comment', 'T212-1', 'Root'),
  (current_setting('test.n_viewer')::uuid, current_setting('test.viewer')::uuid,
   current_setting('test.p1')::uuid, current_setting('test.root')::uuid, 'comment', 'T212-1', 'Root');

insert into public.task_watchers (task_id, project_id, user_id)
values
  (current_setting('test.root')::uuid, current_setting('test.p1')::uuid, current_setting('test.contributor')::uuid),
  (current_setting('test.root')::uuid, current_setting('test.p1')::uuid, current_setting('test.viewer')::uuid)
on conflict do nothing;

create or replace function pg_temp.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', uid::text, 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';
end;
$$;

-- The answer to `expr` for the user `uid`, as text ('null' for NULL).
create or replace function pg_temp.answer(uid uuid, expr text)
returns text
language plpgsql
as $$
declare
  result text;
begin
  perform pg_temp.as_user(uid);
  execute format('select coalesce((%s)::text, ''null'')', expr) into result;
  execute 'set local role postgres';
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Every Role helper, per Role. Answers in people order:
-- Owner, Admin, Manager, Contributor, Viewer, Outsider.
-- ---------------------------------------------------------------------------

create temp table helper_cases (helper text, expr text, answers text[]);
insert into helper_cases values
  ('can_view_project', $$public.can_view_project(current_setting('test.p1')::uuid)$$,
    '{true,true,true,true,true,false}'),
  ('is_project_member', $$public.is_project_member(current_setting('test.p1')::uuid)$$,
    '{true,true,true,true,true,false}'),
  ('is_team_member', $$public.is_team_member(current_setting('test.t1')::uuid)$$,
    '{true,true,true,true,true,false}'),
  ('viewable_project_ids has P1', $$current_setting('test.p1')::uuid in (select public.viewable_project_ids())$$,
    '{true,true,true,true,true,false}'),
  ('viewable_project_ids has P2', $$current_setting('test.p2')::uuid in (select public.viewable_project_ids())$$,
    '{false,false,false,false,false,true}'),
  ('viewable_team_ids has T1', $$current_setting('test.t1')::uuid in (select public.viewable_team_ids())$$,
    '{true,true,true,true,true,false}'),
  ('viewable_team_ids has T2', $$current_setting('test.t2')::uuid in (select public.viewable_team_ids())$$,
    '{false,false,false,false,false,true}'),
  ('has_project_role viewer', $$public.has_project_role(current_setting('test.p1')::uuid, '{viewer}')$$,
    '{true,false,false,false,true,false}'),
  ('has_team_role contributor', $$public.has_team_role(current_setting('test.t1')::uuid, '{contributor}')$$,
    '{true,false,false,true,false,false}'),
  ('can_create_tasks', $$public.can_create_tasks(current_setting('test.p1')::uuid)$$,
    '{true,true,true,false,false,false}'),
  ('can_edit_tasks', $$public.can_edit_tasks(current_setting('test.p1')::uuid)$$,
    '{true,true,true,true,false,false}'),
  ('can_delete_tasks', $$public.can_delete_tasks(current_setting('test.p1')::uuid)$$,
    '{true,true,true,false,false,false}'),
  ('can_manage_board', $$public.can_manage_board(current_setting('test.p1')::uuid)$$,
    '{true,true,true,false,false,false}'),
  ('can_manage_members', $$public.can_manage_members(current_setting('test.p1')::uuid)$$,
    '{true,true,false,false,false,false}'),
  ('can_manage_project_settings', $$public.can_manage_project_settings(current_setting('test.p1')::uuid)$$,
    '{true,true,false,false,false,false}'),
  ('can_manage_team_members', $$public.can_manage_team_members(current_setting('test.t1')::uuid)$$,
    '{true,true,false,false,false,false}'),
  ('can_create_project', $$public.can_create_project(current_setting('test.t1')::uuid)$$,
    '{true,true,false,false,false,false}'),
  ('is_project_owner', $$public.is_project_owner(current_setting('test.p1')::uuid)$$,
    '{true,false,false,false,false,false}'),
  ('is_team_owner', $$public.is_team_owner(current_setting('test.t1')::uuid)$$,
    '{true,false,false,false,false,false}'),
  ('project_member_role_of', $$public.project_member_role_of(current_setting('test.p1')::uuid)$$,
    '{"null",admin,manager,contributor,viewer,"null"}'),
  ('team_member_role_of', $$public.team_member_role_of(current_setting('test.t1')::uuid)$$,
    '{"null",admin,manager,contributor,viewer,"null"}'),
  ('can_manage_task_watcher for the Viewer',
    $$public.can_manage_task_watcher(current_setting('test.p1')::uuid, current_setting('test.viewer')::uuid)$$,
    '{true,true,true,true,true,false}'),
  ('can_manage_task_watcher for the Contributor',
    $$public.can_manage_task_watcher(current_setting('test.p1')::uuid, current_setting('test.contributor')::uuid)$$,
    '{true,true,true,true,false,false}');

select is(
  pg_temp.answer(p.uid, c.expr),
  c.answers[p.ord],
  format('%s is %s for the %s', c.helper, c.answers[p.ord], p.role_name)
)
from helper_cases as c
cross join people as p
order by c.helper, p.ord;

-- The Project and Team sets hold exactly what the per-row helpers admit.
select is(
  pg_temp.answer(p.uid, $$(select array_agg(v order by v) from public.viewable_project_ids() as v)$$),
  pg_temp.answer(p.uid, $$(select array_agg(x.id order by x.id) from public.projects as x where public.can_view_project(x.id))$$),
  format('viewable_project_ids are the Projects can_view_project admits for the %s', p.role_name)
)
from people as p
order by p.ord;

select is(
  pg_temp.answer(p.uid, $$(select array_agg(v order by v) from public.viewable_team_ids() as v)$$),
  pg_temp.answer(p.uid, $$(select array_agg(x.id order by x.id) from public.teams as x where public.is_team_member(x.id))$$),
  format('viewable_team_ids are the Teams is_team_member admits for the %s', p.role_name)
)
from people as p
order by p.ord;

select is(
  pg_temp.answer(current_setting('test.owner')::uuid, $$public.can_view_project('f212ffff-ffff-ffff-ffff-ffffffffffff'::uuid)$$),
  'false',
  'can_view_project is false for a Project that does not exist'
);

select is(
  pg_temp.answer(current_setting('test.owner')::uuid, $$public.can_view_project(null)$$),
  'false',
  'can_view_project is false for a NULL Project'
);

select is(
  pg_temp.answer(current_setting('test.owner')::uuid, $$public.is_team_member(null)$$),
  'false',
  'is_team_member is false for a NULL Team'
);

select is(
  pg_temp.answer(null, $$public.can_view_project(current_setting('test.p1')::uuid)$$),
  'false',
  'can_view_project is false without a user'
);

select is(
  pg_temp.answer(null, $$(select count(*) from public.viewable_project_ids())$$),
  '0',
  'viewable_project_ids is empty without a user'
);

-- ---------------------------------------------------------------------------
-- SELECT policies, per Role
-- ---------------------------------------------------------------------------

select is(
  pg_temp.answer(p.uid, $$(select count(*) from public.tasks where id = current_setting('test.root')::uuid)$$),
  case when p.role_name = 'Outsider' then '0' else '1' end,
  format('the %s %s the Task of P1', p.role_name, case when p.role_name = 'Outsider' then 'does not see' else 'sees' end)
)
from people as p
order by p.ord;

select is(
  pg_temp.answer(p.uid, $$(select count(*) from public.projects where id = current_setting('test.p1')::uuid)$$),
  case when p.role_name = 'Outsider' then '0' else '1' end,
  format('the %s %s P1', p.role_name, case when p.role_name = 'Outsider' then 'does not see' else 'sees' end)
)
from people as p
order by p.ord;

select is(
  pg_temp.answer(p.uid, $$(select count(*) from public.profiles where id = current_setting('test.owner')::uuid)$$),
  case when p.role_name = 'Outsider' then '0' else '1' end,
  format('the %s %s the Owner''s profile', p.role_name, case when p.role_name = 'Outsider' then 'does not see' else 'sees' end)
)
from people as p
order by p.ord;

select is(
  pg_temp.answer(current_setting('test.outsider')::uuid, $$(select count(*) from public.tasks where id = current_setting('test.p2_task')::uuid)$$),
  '1',
  'the Outsider sees the Task of their own P2'
);

-- ---------------------------------------------------------------------------
-- INSERT on tasks: a root Task is Manager+, a Subtask Contributor+. The
-- Outsider is refused by the cross-team matrix test.
-- ---------------------------------------------------------------------------

create or replace function pg_temp.insert_task(uid uuid, parent uuid)
returns text
language plpgsql
as $$
declare
  state text;
begin
  perform pg_temp.as_user(uid);
  insert into public.tasks (project_id, board_id, title, status, position, author_id, task_type, parent_id)
  values (
    current_setting('test.p1')::uuid, current_setting('test.board')::uuid,
    'Inserted', 'todo', 1, uid, 'task', parent
  );
  execute 'set local role postgres';
  return 'inserted';
exception when others then
  get stacked diagnostics state = returned_sqlstate;
  execute 'set local role postgres';
  return state;
end;
$$;

select is(
  pg_temp.insert_task(p.uid, null),
  case when p.role_name in ('Owner', 'Admin', 'Manager') then 'inserted' else '42501' end,
  format('the %s %s a root Task', p.role_name,
    case when p.role_name in ('Owner', 'Admin', 'Manager') then 'inserts' else 'cannot insert' end)
)
from people as p
where p.role_name <> 'Outsider'
order by p.ord;

select is(
  pg_temp.insert_task(p.uid, current_setting('test.root')::uuid),
  case when p.role_name in ('Owner', 'Admin', 'Manager', 'Contributor') then 'inserted' else '42501' end,
  format('the %s %s a Subtask', p.role_name,
    case when p.role_name in ('Owner', 'Admin', 'Manager', 'Contributor') then 'inserts' else 'cannot insert' end)
)
from people as p
where p.role_name <> 'Outsider'
order by p.ord;

-- ---------------------------------------------------------------------------
-- notifications and task_watchers: the recipient / the Watcher only
-- ---------------------------------------------------------------------------

-- How many rows `stmt` changes for the user `uid`.
create or replace function pg_temp.rows_changed(uid uuid, stmt text)
returns int
language plpgsql
as $$
declare
  n int;
begin
  perform pg_temp.as_user(uid);
  execute stmt;
  get diagnostics n = row_count;
  execute 'set local role postgres';
  return n;
end;
$$;

select is(
  pg_temp.answer(current_setting('test.contributor')::uuid, $$(
    select array_agg(id) from public.notifications
    where id in (current_setting('test.n_contributor')::uuid, current_setting('test.n_viewer')::uuid)
  )$$),
  format('{%s}', current_setting('test.n_contributor')),
  'the Contributor sees their own Notification and not the Viewer''s'
);

select is(
  pg_temp.rows_changed(
    current_setting('test.contributor')::uuid,
    $$update public.notifications set read_at = now() where id = current_setting('test.n_contributor')::uuid$$
  ),
  1,
  'the Contributor marks their own Notification read'
);

select is(
  pg_temp.rows_changed(
    current_setting('test.contributor')::uuid,
    $$update public.notifications set read_at = now() where id = current_setting('test.n_viewer')::uuid$$
  ),
  0,
  'the Contributor cannot mark the Viewer''s Notification read'
);

select is(
  pg_temp.rows_changed(
    current_setting('test.contributor')::uuid,
    $$update public.task_watchers set created_at = now() where task_id = current_setting('test.root')::uuid and user_id = current_setting('test.contributor')::uuid$$
  ),
  1,
  'the Contributor updates their own Watch'
);

select is(
  pg_temp.rows_changed(
    current_setting('test.contributor')::uuid,
    $$update public.task_watchers set created_at = now() where task_id = current_setting('test.root')::uuid and user_id = current_setting('test.viewer')::uuid$$
  ),
  0,
  'the Contributor cannot update the Viewer''s Watch'
);

-- ---------------------------------------------------------------------------
-- Policy shape: what the Supabase advisor checks
-- ---------------------------------------------------------------------------

-- auth_rls_initplan: auth.<fn>() read once per statement, through a subquery.
select is(
  (
    select array_agg(policyname::text order by policyname)
    from pg_policies
    where schemaname = 'public'
      and policyname in (
        'notifications_select_recipient_only',
        'notifications_update_recipient_only',
        'task_watchers_update_self_only'
      )
      and coalesce(qual, '') like '%( SELECT auth.uid() AS uid)%'
  ),
  array[
    'notifications_select_recipient_only',
    'notifications_update_recipient_only',
    'task_watchers_update_self_only'
  ],
  'the three recipient / self policies read auth.uid() through a subquery'
);

select is_empty(
  $$
    select tablename || '.' || policyname
    from pg_policies
    where schemaname = 'public'
      and (
        regexp_replace(coalesce(qual, ''), '\( SELECT auth\.[a-z_]+\(\) AS [a-z_]+\)', '', 'g') ~ 'auth\.[a-z_]+\('
        or regexp_replace(coalesce(with_check, ''), '\( SELECT auth\.[a-z_]+\(\) AS [a-z_]+\)', '', 'g') ~ 'auth\.[a-z_]+\('
      )
  $$,
  'no public policy calls auth.<fn>() once per row'
);

-- multiple_permissive_policies: one permissive policy per table, role and command.
select is(
  (
    select count(*)::int
    from pg_policies
    where schemaname = 'public'
      and tablename = 'tasks'
      and cmd = 'INSERT'
      and permissive = 'PERMISSIVE'
  ),
  1,
  'tasks has one permissive INSERT policy'
);

select is_empty(
  $$
    select a.tablename || ' ' || a.cmd || ': ' || a.policyname || ', ' || b.policyname
    from pg_policies as a
    join pg_policies as b
      on b.schemaname = a.schemaname
     and b.tablename = a.tablename
     and b.policyname > a.policyname
     and b.permissive = 'PERMISSIVE'
     and (b.cmd = a.cmd or 'ALL' in (a.cmd, b.cmd))
     and b.roles && a.roles
    where a.schemaname = 'public'
      and a.permissive = 'PERMISSIVE'
  $$,
  'no public table has two permissive policies for the same role and command'
);

-- Project / Team access in a SELECT policy: one set per statement, not a
-- helper call per row. One case per policy: a policy that is missing (renamed
-- or dropped) reads as false, not as left out.
select ok(
  coalesce(
    (
      select coalesce(p.qual, '') like '%viewable_project_ids()%'
      from pg_policies as p
      where p.schemaname = 'public'
        and p.tablename = c.tablename
        and p.policyname = c.policyname
        and p.cmd = 'SELECT'
    ),
    false
  ),
  format('%s on %s exists and reads viewable_project_ids()', c.policyname, c.tablename)
)
from (
  values
    ('tasks', 'tasks_select_member'),
    ('boards', 'boards_select_member'),
    ('task_labels', 'task_labels_select_member')
) as c (tablename, policyname);

-- A `for all` policy governs SELECT too, so it is read as well.
select is_empty(
  $$
    select tablename || '.' || policyname
    from pg_policies
    where schemaname = 'public'
      and cmd in ('SELECT', 'ALL')
      and coalesce(qual, '') ~ '(can_view_project|is_project_member|is_team_member)\('
  $$,
  'no SELECT or ALL policy on a public table calls can_view_project, is_project_member or is_team_member'
);

select * from finish();
rollback;
