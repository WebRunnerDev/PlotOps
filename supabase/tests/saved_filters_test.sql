-- STORY-329: who sees, creates, edits and deletes Saved filters
-- (20261213120000_saved_filters.sql). The Guest twin's cases are in
-- src/features/list/api/guest-saved-filters.seam.test.ts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(34);

select set_config('test.owner', 'e3111111-1111-1111-1111-111111111111', true);
select set_config('test.manager', 'e3222222-2222-2222-2222-222222222222', true);
select set_config('test.contributor', 'e3333333-3333-3333-3333-333333333333', true);
select set_config('test.other_contributor', 'e3444444-4444-4444-4444-444444444444', true);
select set_config('test.viewer', 'e3555555-5555-5555-5555-555555555555', true);
select set_config('test.outsider', 'e3666666-6666-6666-6666-666666666666', true);
select set_config('test.team', 'e3777777-7777-7777-7777-777777777777', true);
select set_config('test.project', 'e3888888-8888-8888-8888-888888888888', true);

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
    (current_setting('test.owner')::uuid, 'saved-filters-owner@test.com'),
    (current_setting('test.manager')::uuid, 'saved-filters-manager@test.com'),
    (current_setting('test.contributor')::uuid, 'saved-filters-contributor@test.com'),
    (current_setting('test.other_contributor')::uuid, 'saved-filters-contributor-2@test.com'),
    (current_setting('test.viewer')::uuid, 'saved-filters-viewer@test.com'),
    (current_setting('test.outsider')::uuid, 'saved-filters-outsider@test.com')
) as u (id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'saved-filters-owner'),
  (current_setting('test.manager')::uuid, 'saved-filters-manager'),
  (current_setting('test.contributor')::uuid, 'saved-filters-contributor'),
  (current_setting('test.other_contributor')::uuid, 'saved-filters-contributor-2'),
  (current_setting('test.viewer')::uuid, 'saved-filters-viewer'),
  (current_setting('test.outsider')::uuid, 'saved-filters-outsider')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'Saved Filters Team'
);

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.manager')::uuid, 'manager'),
  (current_setting('test.team')::uuid, current_setting('test.contributor')::uuid, 'contributor'),
  (current_setting('test.team')::uuid, current_setting('test.other_contributor')::uuid, 'contributor'),
  (current_setting('test.team')::uuid, current_setting('test.viewer')::uuid, 'viewer');

insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'Saved Filters Fixture',
  'saved-filters-fixture'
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

-- SQL that saves a filter as the current user and returns its id.
create or replace function pg_temp.insert_filter_sql(p_name text, p_visibility text)
returns text
language sql
as $$
  select format(
    $f$insert into public.saved_filters (project_id, name, visibility, query)
       values (%L::uuid, %L, %L, '{"c":"done:isNot","text":"checkout"}'::jsonb)
       returning id$f$,
    current_setting('test.project'), p_name, p_visibility
  );
$$;

-- How many rows an UPDATE / DELETE as the current user touched.
create or replace function pg_temp.rename_count(p_id uuid, p_name text)
returns integer
language plpgsql
as $$
declare
  v_count integer;
begin
  update public.saved_filters set name = p_name where id = p_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function pg_temp.delete_count(p_id uuid)
returns integer
language plpgsql
as $$
declare
  v_count integer;
begin
  delete from public.saved_filters where id = p_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


-- ---------------------------------------------------------------------------
-- Creating: personal for every Role, team for Contributor+
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.viewer')::uuid);

with created as (
    insert into public.saved_filters (project_id, name, visibility, query)
    values (current_setting('test.project')::uuid, 'My open work', 'personal', '{"c":"done:isNot"}'::jsonb)
    returning id
)
select set_config('test.viewer_personal', (select id::text from created), true);

select isnt(
  current_setting('test.viewer_personal'),
  '',
  'A Viewer saves a personal filter'
);

select throws_ok(
  pg_temp.insert_filter_sql('Viewer team filter', 'team'),
  '42501',
  'Only Contributor+ can share a Saved filter with the Team',
  'A Viewer cannot save a team filter'
);

select throws_ok(
  format(
    $$update public.saved_filters set visibility = 'team' where id = %L::uuid$$,
    current_setting('test.viewer_personal')
  ),
  '42501',
  'Only Contributor+ can share a Saved filter with the Team',
  'A Viewer cannot turn their personal filter into a team filter'
);

select throws_ok(
  format(
    $$insert into public.saved_filters (project_id, author_id, name, query)
      values (%L::uuid, %L::uuid, 'Someone else''s', '{}'::jsonb)$$,
    current_setting('test.project'),
    current_setting('test.contributor')
  ),
  '42501',
  null,
  'Nobody names another person as the author of a filter'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

with created as (
    insert into public.saved_filters (project_id, name, visibility, query)
    values (current_setting('test.project')::uuid, 'Release blockers', 'team', '{"c":"blocked:is"}'::jsonb)
    returning id
)
select set_config('test.team_filter', (select id::text from created), true);

select is(
  (select f.author_id from public.saved_filters as f where f.id = current_setting('test.team_filter')::uuid),
  current_setting('test.contributor')::uuid,
  'A Contributor saves a team filter and is its author'
);

with created as (
    insert into public.saved_filters (project_id, name, visibility, query)
    values (current_setting('test.project')::uuid, 'Mine', 'personal', '{}'::jsonb)
    returning id
)
select set_config('test.contributor_personal', (select id::text from created), true);

-- ---------------------------------------------------------------------------
-- Seeing: team filters by the Team, personal ones by the author only
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.viewer_personal')::uuid),
  0,
  'A Contributor does not see a Viewer''s personal filter'
);

select pg_temp.as_user(current_setting('test.viewer')::uuid);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.team_filter')::uuid),
  1,
  'A Viewer sees a team filter'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.contributor_personal')::uuid),
  0,
  'A Manager does not see a Contributor''s personal filter'
);

select is(
  pg_temp.rename_count(current_setting('test.contributor_personal')::uuid, 'Renamed by a Manager'),
  0,
  'A Manager cannot rename a Contributor''s personal filter'
);

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.team_filter')::uuid),
  0,
  'Someone outside the Team does not see a team filter'
);

select throws_ok(
  pg_temp.insert_filter_sql('Outsider filter', 'personal'),
  '42501',
  null,
  'Someone outside the Team cannot save a filter in its Project'
);

-- ---------------------------------------------------------------------------
-- Editing and deleting a team filter: its author or Manager+
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.viewer')::uuid);

select is(
  pg_temp.rename_count(current_setting('test.team_filter')::uuid, 'Renamed by a Viewer'),
  0,
  'A Viewer cannot rename a team filter'
);

select pg_temp.as_user(current_setting('test.other_contributor')::uuid);

select is(
  pg_temp.rename_count(current_setting('test.team_filter')::uuid, 'Renamed by another Contributor'),
  0,
  'A Contributor cannot rename another person''s team filter'
);

select is(
  pg_temp.delete_count(current_setting('test.team_filter')::uuid),
  0,
  'A Contributor cannot delete another person''s team filter'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select is(
  pg_temp.rename_count(current_setting('test.team_filter')::uuid, 'Release blockers (author)'),
  1,
  'The author renames their team filter'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select is(
  pg_temp.rename_count(current_setting('test.team_filter')::uuid, 'Release blockers (manager)'),
  1,
  'A Manager renames another person''s team filter'
);

select throws_ok(
  format(
    $$update public.saved_filters set visibility = 'personal' where id = %L::uuid$$,
    current_setting('test.team_filter')
  ),
  '42501',
  'Only the author of a Saved filter can change who sees it',
  'A Manager cannot make another person''s team filter personal'
);

select throws_ok(
  format(
    $$update public.saved_filters set author_id = %L::uuid where id = %L::uuid$$,
    current_setting('test.manager'),
    current_setting('test.team_filter')
  ),
  '42501',
  null,
  'A Manager cannot take over the authorship of a team filter'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select lives_ok(
  format(
    $$update public.saved_filters set visibility = 'personal' where id = %L::uuid$$,
    current_setting('test.team_filter')
  ),
  'The author makes their team filter personal'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select is(
  (select count(*)::integer from public.saved_filters where id = current_setting('test.team_filter')::uuid),
  0,
  'A team filter made personal leaves the Manager''s sight'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

-- The team filter is personal now: the next cases share it back.
select set_config('test.personal_made_team', current_setting('test.team_filter'), true);

select lives_ok(
  format(
    $$update public.saved_filters set visibility = 'team' where id = %L::uuid$$,
    current_setting('test.personal_made_team')
  ),
  'A Contributor shares their personal filter with the Team'
);

select pg_temp.as_user(current_setting('test.manager')::uuid);

select is(
  pg_temp.delete_count(current_setting('test.personal_made_team')::uuid),
  1,
  'A Manager deletes another person''s team filter'
);

-- ---------------------------------------------------------------------------
-- Names and the stored query
-- ---------------------------------------------------------------------------

select lives_ok(
  pg_temp.insert_filter_sql('Sprint review', 'team'),
  'A Manager saves a team filter named Sprint review'
);

select throws_ok(
  pg_temp.insert_filter_sql('sprint REVIEW', 'team'),
  '23505',
  null,
  'A second team filter of the Project cannot take the same name in another case'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select lives_ok(
  pg_temp.insert_filter_sql('Sprint review', 'personal'),
  'A personal filter may share its name with a team filter'
);

select throws_ok(
  pg_temp.insert_filter_sql('  ', 'personal'),
  '23514',
  null,
  'A blank name is refused'
);

select throws_ok(
  format(
    $$insert into public.saved_filters (project_id, name, query)
      values (%L::uuid, 'Odd query', '{"c":"done:isNot","limit":"5"}'::jsonb)$$,
    current_setting('test.project')
  ),
  '23514',
  null,
  'A query with a key the List does not write is refused'
);

-- STORY-330: the List URL's grouping by OR (`w`).
select lives_ok(
  format(
    $$insert into public.saved_filters (project_id, name, query)
      values (%L::uuid, 'Urgent or unassigned', '{"c":"priority:is:urgent;assignee:isEmpty","w":"or(0,1)"}'::jsonb)$$,
    current_setting('test.project')
  ),
  'A query whose conditions are joined by OR (`w`) is stored'
);

-- The stored query as text: `{"text": "` + n characters + `"}` is n + 12 bytes.
select lives_ok(
  format(
    $$insert into public.saved_filters (project_id, name, query)
      values (%L::uuid, 'Query of 8 KiB', jsonb_build_object('text', repeat('x', 8180)))$$,
    current_setting('test.project')
  ),
  'A query of exactly 8 KiB as stored is accepted'
);

select throws_ok(
  format(
    $$insert into public.saved_filters (project_id, name, query)
      values (%L::uuid, 'Query over 8 KiB', jsonb_build_object('text', repeat('x', 8181)))$$,
    current_setting('test.project')
  ),
  '23514',
  null,
  'A query over 8 KiB as stored is refused'
);

-- ---------------------------------------------------------------------------
-- Cap: 50 personal filters per author per Project
-- ---------------------------------------------------------------------------

-- The Contributor holds 4 personal filters ("Mine", "Sprint review",
-- "Urgent or unassigned", "Query of 8 KiB").
insert into public.saved_filters (project_id, name, query)
select current_setting('test.project')::uuid, 'Personal ' || n, '{}'::jsonb
from generate_series(1, 46) as n;

select throws_ok(
  pg_temp.insert_filter_sql('Personal 49', 'personal'),
  'P0001',
  'You hold at most 50 personal Saved filters in a Project',
  'A 51st personal filter of one author in a Project is refused'
);

select pg_temp.as_user(current_setting('test.other_contributor')::uuid);

select lives_ok(
  pg_temp.insert_filter_sql('Personal 49', 'personal'),
  'Another author still saves a personal filter in that Project'
);

-- ---------------------------------------------------------------------------
-- Cap: 50 team filters per Project
-- ---------------------------------------------------------------------------

select pg_temp.as_user(current_setting('test.manager')::uuid);

-- The Project holds 1 team filter ("Sprint review").
insert into public.saved_filters (project_id, name, visibility, query)
select current_setting('test.project')::uuid, 'Team ' || n, 'team', '{}'::jsonb
from generate_series(1, 49) as n;

select throws_ok(
  pg_temp.insert_filter_sql('Team 50', 'team'),
  'P0001',
  'A Project holds at most 50 team Saved filters',
  'A 51st team filter in a Project is refused'
);

select pg_temp.as_user(current_setting('test.contributor')::uuid);

select throws_ok(
  format(
    $$update public.saved_filters set visibility = 'team' where id = %L::uuid$$,
    current_setting('test.contributor_personal')
  ),
  'P0001',
  'A Project holds at most 50 team Saved filters',
  'A personal filter cannot be shared with the Team while the Project holds 50 team filters'
);

select * from finish();
rollback;
