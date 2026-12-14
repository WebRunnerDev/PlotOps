-- TASK-341: moving a Project to another Team
-- (20261214130000_move_project_to_team.sql).
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists pgrowlocks with schema extensions;

select plan(32);

-- People
select set_config('test.owner', 'f3410000-0000-0000-0000-000000000001', true);        -- Owner of A, B, E
select set_config('test.source_admin', 'f3410000-0000-0000-0000-000000000002', true); -- Admin of A and B
select set_config('test.stays', 'f3410000-0000-0000-0000-000000000003', true);        -- Contributor of A and B
select set_config('test.leaves', 'f3410000-0000-0000-0000-000000000004', true);       -- Contributor of A only
select set_config('test.host', 'f3410000-0000-0000-0000-000000000005', true);         -- Owner of C, D, F
select set_config('test.outsider', 'f3410000-0000-0000-0000-000000000006', true);
-- Teams
select set_config('test.team_a', 'f3411111-0000-0000-0000-00000000000a', true); -- source
select set_config('test.team_b', 'f3411111-0000-0000-0000-00000000000b', true); -- owned target
select set_config('test.team_c', 'f3411111-0000-0000-0000-00000000000c', true); -- owner is its Admin
select set_config('test.team_d', 'f3411111-0000-0000-0000-00000000000d', true); -- owner is its Manager
select set_config('test.team_e', 'f3411111-0000-0000-0000-00000000000e', true); -- full: 10 Projects
select set_config('test.team_f', 'f3411111-0000-0000-0000-00000000000f', true); -- links the same GitHub repo
-- Rows
select set_config('test.project', 'f3412222-0000-0000-0000-000000000001', true);
select set_config('test.repeat_project', 'f3412222-0000-0000-0000-000000000002', true);
select set_config('test.racing_project', 'f3412222-0000-0000-0000-000000000003', true); -- in A; F links its repo meanwhile
select set_config('test.task', 'f3413333-0000-0000-0000-000000000001', true);
select set_config('test.filter_leaves', 'f3414444-0000-0000-0000-000000000001', true);
select set_config('test.filter_stays', 'f3414444-0000-0000-0000-000000000002', true);
select set_config('test.filter_team', 'f3414444-0000-0000-0000-000000000003', true);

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
    (current_setting('test.owner')::uuid, 'move-owner@test.com'),
    (current_setting('test.source_admin')::uuid, 'move-source-admin@test.com'),
    (current_setting('test.stays')::uuid, 'move-stays@test.com'),
    (current_setting('test.leaves')::uuid, 'move-leaves@test.com'),
    (current_setting('test.host')::uuid, 'move-host@test.com'),
    (current_setting('test.outsider')::uuid, 'move-outsider@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'move-owner'),
  (current_setting('test.source_admin')::uuid, 'move-source-admin'),
  (current_setting('test.stays')::uuid, 'move-stays'),
  (current_setting('test.leaves')::uuid, 'move-leaves'),
  (current_setting('test.host')::uuid, 'move-host'),
  (current_setting('test.outsider')::uuid, 'move-outsider')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values
  (current_setting('test.team_a')::uuid, current_setting('test.owner')::uuid, 'Move A'),
  (current_setting('test.team_b')::uuid, current_setting('test.owner')::uuid, 'Move B'),
  (current_setting('test.team_e')::uuid, current_setting('test.owner')::uuid, 'Move E'),
  (current_setting('test.team_c')::uuid, current_setting('test.host')::uuid, 'Move C'),
  (current_setting('test.team_d')::uuid, current_setting('test.host')::uuid, 'Move D'),
  (current_setting('test.team_f')::uuid, current_setting('test.host')::uuid, 'Move F');

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team_a')::uuid, current_setting('test.source_admin')::uuid, 'admin'),
  (current_setting('test.team_a')::uuid, current_setting('test.stays')::uuid, 'contributor'),
  (current_setting('test.team_a')::uuid, current_setting('test.leaves')::uuid, 'contributor'),
  (current_setting('test.team_b')::uuid, current_setting('test.source_admin')::uuid, 'admin'),
  (current_setting('test.team_b')::uuid, current_setting('test.stays')::uuid, 'contributor'),
  (current_setting('test.team_c')::uuid, current_setting('test.owner')::uuid, 'admin'),
  (current_setting('test.team_d')::uuid, current_setting('test.owner')::uuid, 'manager'),
  (current_setting('test.team_f')::uuid, current_setting('test.owner')::uuid, 'admin');

insert into public.projects (id, team_id, name, slug)
values
  (current_setting('test.project')::uuid, current_setting('test.team_a')::uuid, 'Move me', 'move-me'),
  -- Team B already uses the slug.
  (current_setting('test.repeat_project')::uuid, current_setting('test.team_b')::uuid, 'Same slug', 'move-me'),
  (current_setting('test.racing_project')::uuid, current_setting('test.team_a')::uuid, 'Races a link', 'races-a-link');

insert into public.projects (team_id, name, slug)
select current_setting('test.team_e')::uuid, 'Full ' || n, 'full-' || n
from generate_series(1, 10) as n;

insert into public.projects (team_id, name, slug)
values (current_setting('test.team_f')::uuid, 'Has the repo', 'has-the-repo');

insert into public.project_repositories (project_id, team_id, github_repo_id, github_full_name, github_html_url)
values
  (current_setting('test.project')::uuid, current_setting('test.team_a')::uuid, 341001, 'acme/web', 'https://github.com/acme/web'),
  (current_setting('test.project')::uuid, current_setting('test.team_a')::uuid, 341002, 'acme/api', 'https://github.com/acme/api'),
  (
    (select id from public.projects where slug = 'has-the-repo'),
    current_setting('test.team_f')::uuid, 341001, 'acme/web', 'https://github.com/acme/web'
  ),
  (current_setting('test.racing_project')::uuid, current_setting('test.team_a')::uuid, 341003, 'acme/docs', 'https://github.com/acme/docs'),
  (
    (select id from public.projects where slug = 'has-the-repo'),
    current_setting('test.team_f')::uuid, 341003, 'acme/docs', 'https://github.com/acme/docs'
  );

insert into public.tasks (id, project_id, board_id, title, status, assignee_id, author_id)
select
  current_setting('test.task')::uuid,
  b.project_id,
  b.id,
  'Held by someone who leaves',
  (select c.id from public.board_columns as c where c.board_id = b.id order by c.position limit 1),
  current_setting('test.leaves')::uuid,
  current_setting('test.leaves')::uuid
from public.boards as b
where b.project_id = current_setting('test.project')::uuid
limit 1;

-- The auto-watch trigger may already have enrolled the Assignee and Author;
-- the fixture does not lean on it.
insert into public.task_watchers (task_id, project_id, user_id)
values
  (current_setting('test.task')::uuid, current_setting('test.project')::uuid, current_setting('test.leaves')::uuid),
  (current_setting('test.task')::uuid, current_setting('test.project')::uuid, current_setting('test.stays')::uuid)
on conflict do nothing;

select set_config(
  'test.task_key',
  (select task_key from public.tasks where id = current_setting('test.task')::uuid),
  true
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

create or replace function pg_temp.as_postgres()
returns void
language plpgsql
as $$
begin
  execute 'reset role';
  execute 'set local role postgres';
end;
$$;

-- A move of the Project named by the setting `p_project` into the Team
-- named by `p_team`.
create or replace function pg_temp.move_sql(p_project text, p_team text)
returns text
language sql
as $$
  select format(
    $f$select public.move_project_to_team(%L::uuid, %L::uuid)$f$,
    current_setting(p_project), current_setting(p_team)
  );
$$;

-- SQLSTATE and hint of a refused move, as the app reads them.
create or replace function pg_temp.move_error(p_project text, p_team text)
returns text
language plpgsql
as $$
declare
  v_state text;
  v_hint text;
begin
  execute pg_temp.move_sql(p_project, p_team);
  return 'moved';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint;
  return v_state || ' ' || v_hint;
end;
$$;

-- Saved filters, each under its author's claims (the guard reads auth.uid()).
select set_config('request.jwt.claim.sub', current_setting('test.leaves'), true);
insert into public.saved_filters (id, project_id, author_id, name, visibility, query)
values
  (current_setting('test.filter_leaves')::uuid, current_setting('test.project')::uuid, current_setting('test.leaves')::uuid, 'Mine', 'personal', '{}'::jsonb),
  (current_setting('test.filter_team')::uuid, current_setting('test.project')::uuid, current_setting('test.leaves')::uuid, 'Shared', 'team', '{}'::jsonb);

select set_config('request.jwt.claim.sub', current_setting('test.stays'), true);
insert into public.saved_filters (id, project_id, author_id, name, visibility, query)
values
  (current_setting('test.filter_stays')::uuid, current_setting('test.project')::uuid, current_setting('test.stays')::uuid, 'Mine', 'personal', '{}'::jsonb);

-- ---------------------------------------------------------------------------
-- Project cap: a new Project and a move into the Team queue on its row
-- ---------------------------------------------------------------------------

-- Team D holds no Project yet and no move locks it (moves into D are refused
-- before the lock). An INSERT alone only key-shares the row for its foreign
-- key, which does not wait on the move's lock.
insert into public.projects (team_id, name, slug)
values (current_setting('test.team_d')::uuid, 'Locks its Team', 'locks-its-team');

select ok(
  (select 'For No Key Update' = any(l.modes)
   from extensions.pgrowlocks('public.teams') as l
   where l.locked_row = (select ctid from public.teams where id = current_setting('test.team_d')::uuid)),
  'creating a Project locks its Team row as move_project_to_team does'
);

-- ---------------------------------------------------------------------------
-- Who may move: the Owner of the source Team, Admin+ of the target
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.source_admin')::uuid);

select throws_ok(
  pg_temp.move_sql('test.project', 'test.team_b'),
  '42501',
  'Only the Owner can move a Project',
  'an Admin of the source Team who is Admin of the target cannot move the Project'
);

select is(
  pg_temp.move_error('test.project', 'test.team_b'),
  '42501 project_move_source_owner',
  'a refusal for rights in the source Team carries the hint project_move_source_owner'
);

select throws_ok(
  format($$select * from public.list_project_move_targets(%L::uuid)$$, current_setting('test.project')),
  '42501',
  'Only the Owner can move a Project',
  'an Admin of the source Team cannot list move targets'
);

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select throws_ok(
  pg_temp.move_sql('test.project', 'test.team_b'),
  '42501',
  'Only the Owner can move a Project',
  'a user outside the source Team cannot move the Project'
);

select pg_temp.as_user(current_setting('test.owner')::uuid);

select throws_ok(
  pg_temp.move_sql('test.project', 'test.team_d'),
  '42501',
  'Only Admin+ of the target Team can move a Project into it',
  'the Owner cannot move the Project into a Team where they are a Manager'
);

select is(
  pg_temp.move_error('test.project', 'test.team_d'),
  '42501 project_move_target_admin',
  'a refusal for rights in the target Team carries the hint project_move_target_admin'
);

select throws_ok(
  format(
    $$select public.move_project_to_team(%L::uuid, 'f3411111-0000-0000-0000-000000000099'::uuid)$$,
    current_setting('test.project')
  ),
  '42501',
  'Only Admin+ of the target Team can move a Project into it',
  'the Owner cannot move the Project into a Team that does not exist'
);

select throws_ok(
  pg_temp.move_sql('test.project', 'test.team_a'),
  '22023',
  'The Project is already in this Team',
  'the Owner cannot move the Project into its own Team'
);

select throws_ok(
  format(
    $$select public.move_project_to_team('f3412222-0000-0000-0000-000000000099'::uuid, %L::uuid)$$,
    current_setting('test.team_b')
  ),
  'P0002',
  'Project not found',
  'an unknown Project is not found'
);

-- ---------------------------------------------------------------------------
-- Refusals: Project cap, GitHub repository already in the target Team
-- ---------------------------------------------------------------------------

select throws_ok(
  pg_temp.move_sql('test.project', 'test.team_e'),
  'P0001',
  'A Team may hold at most 10 Projects',
  'a move into a Team holding 10 Projects is refused'
);

select throws_ok(
  pg_temp.move_sql('test.project', 'test.team_f'),
  'P0001',
  'Already linked to another Project of the target Team: acme/web',
  'a move into a Team that links the same GitHub repository is refused'
);

-- ---------------------------------------------------------------------------
-- list_project_move_targets: the same rules, before the click
-- ---------------------------------------------------------------------------

select results_eq(
  format(
    $$select team_name from public.list_project_move_targets(%L::uuid)$$,
    current_setting('test.project')
  ),
  $$values ('Move B'), ('Move C'), ('Move E'), ('Move F')$$,
  'targets are the other Teams the Owner owns or is an Admin of'
);

select is(
  (select project_count from public.list_project_move_targets(current_setting('test.project')::uuid)
   where team_id = current_setting('test.team_e')::uuid),
  10,
  'a target reports its Project count'
);

select is(
  (select taken_repositories from public.list_project_move_targets(current_setting('test.project')::uuid)
   where team_id = current_setting('test.team_f')::uuid),
  array['acme/web'],
  'a target reports the GitHub repositories it already links'
);

select is(
  (select leaving_user_ids from public.list_project_move_targets(current_setting('test.project')::uuid)
   where team_id = current_setting('test.team_b')::uuid),
  array[current_setting('test.leaves')::uuid],
  'a target reports the people of the source Team who are not in it'
);

select is(
  (select new_slug from public.list_project_move_targets(current_setting('test.project')::uuid)
   where team_id = current_setting('test.team_b')::uuid),
  'move-me-2',
  'a target that already uses the slug reports the suffixed slug the Project would take'
);

select is(
  (select new_slug from public.list_project_move_targets(current_setting('test.project')::uuid)
   where team_id = current_setting('test.team_c')::uuid),
  'move-me',
  'a target with the slug free reports the Project''s own slug'
);

-- ---------------------------------------------------------------------------
-- The move
-- ---------------------------------------------------------------------------

select lives_ok(
  pg_temp.move_sql('test.project', 'test.team_b'),
  'the Owner of both Teams moves the Project'
);

select pg_temp.as_postgres();

select is(
  (select team_id from public.projects where id = current_setting('test.project')::uuid),
  current_setting('test.team_b')::uuid,
  'the Project is in the target Team'
);

select is(
  (select array_agg(distinct team_id) from public.project_repositories
   where project_id = current_setting('test.project')::uuid),
  array[current_setting('test.team_b')::uuid],
  'its Repositories carry the target Team'
);

select is(
  (select slug from public.projects where id = current_setting('test.project')::uuid),
  'move-me-2',
  'a slug the target Team already uses gets a free suffix'
);

select is(
  (select count(*)::integer from public.task_watchers
   where task_id = current_setting('test.task')::uuid
     and user_id = current_setting('test.leaves')::uuid),
  0,
  'the Watch of a person not in the target Team is deleted'
);

select is(
  (select count(*)::integer from public.task_watchers
   where task_id = current_setting('test.task')::uuid
     and user_id = current_setting('test.stays')::uuid),
  1,
  'the Watch of a person in the target Team stays'
);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.filter_leaves')::uuid),
  0,
  'the personal Saved filter of a person not in the target Team is deleted'
);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.filter_stays')::uuid),
  1,
  'the personal Saved filter of a person in the target Team stays'
);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.filter_team')::uuid),
  1,
  'a team Saved filter stays with the Project'
);

select is(
  (select array[assignee_id, author_id] from public.tasks where id = current_setting('test.task')::uuid),
  array[current_setting('test.leaves')::uuid, current_setting('test.leaves')::uuid],
  'Assignee and Author who are not in the target Team stay on the Task'
);

select pg_temp.as_user(current_setting('test.leaves')::uuid);

select is(
  (select count(*)::integer from public.tasks where project_id = current_setting('test.project')::uuid),
  0,
  'a person only in the source Team no longer sees the Project''s Tasks'
);

select pg_temp.as_user(current_setting('test.stays')::uuid);

select is(
  (select task_key from public.tasks where id = current_setting('test.task')::uuid),
  current_setting('test.task_key'),
  'a person in the target Team sees the Task under its old key'
);

-- Admin+ of the target is enough: the Project, now in B (owned), moves on
-- into C (Admin).
select set_config('test.project_in_owned_team', current_setting('test.project'), true);
select pg_temp.as_user(current_setting('test.owner')::uuid);

select lives_ok(
  pg_temp.move_sql('test.project_in_owned_team', 'test.team_c'),
  'the Owner moves the Project into a Team where they are an Admin'
);

-- A repository linked in the target Team after the check: the check is
-- stubbed to miss it, as it would when the link lands between the check and
-- the update.
select pg_temp.as_postgres();

create or replace function public.project_move_taken_repositories(p_project_id uuid, p_team_id uuid)
returns text[]
language sql
security definer
set search_path = ''
as $$ select '{}'::text[] $$;

select pg_temp.as_user(current_setting('test.owner')::uuid);

select is(
  pg_temp.move_error('test.racing_project', 'test.team_f'),
  'P0001 project_move_repository_taken',
  'a repository linked in the target Team after the check refuses the move with its hint'
);

select finish();
rollback;
