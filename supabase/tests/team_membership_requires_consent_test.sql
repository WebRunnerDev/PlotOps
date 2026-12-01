-- BUG-167: membership and ownership cannot be forced on a user without consent.
begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

select set_config('test.owner', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
select set_config('test.admin', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
select set_config('test.victim', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
select set_config('test.puppet', 'dddddddd-dddd-dddd-dddd-dddddddddddd', true);
select set_config('test.team', '11111111-1111-1111-1111-111111111111', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.admin')::uuid, 'authenticated', 'authenticated', 'admin@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.victim')::uuid, 'authenticated', 'authenticated', 'victim@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.puppet')::uuid, 'authenticated', 'authenticated', 'puppet@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'owner'),
  (current_setting('test.admin')::uuid, 'admin'),
  (current_setting('test.victim')::uuid, 'victim'),
  (current_setting('test.puppet')::uuid, 'puppet')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values (current_setting('test.team')::uuid, current_setting('test.owner')::uuid, 'Acme');

insert into public.team_members (team_id, user_id, role)
values
  (
    current_setting('test.team')::uuid,
    current_setting('test.admin')::uuid,
    'admin'::public.project_member_role
  ),
  (
    current_setting('test.team')::uuid,
    current_setting('test.puppet')::uuid,
    'contributor'::public.project_member_role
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

-- Owner cannot add an arbitrary user as a Member
select pg_temp.as_user(current_setting('test.owner')::uuid);
select throws_ok(
  $$insert into public.team_members (team_id, user_id, role)
    values (
      current_setting('test.team')::uuid,
      current_setting('test.victim')::uuid,
      'contributor'::public.project_member_role
    )$$,
  '42501',
  null,
  'owner cannot insert a team_members row for another user'
);

-- Admin cannot either
select pg_temp.as_user(current_setting('test.admin')::uuid);
select throws_ok(
  $$insert into public.team_members (team_id, user_id, role)
    values (
      current_setting('test.team')::uuid,
      current_setting('test.victim')::uuid,
      'contributor'::public.project_member_role
    )$$,
  '42501',
  null,
  'admin cannot insert a team_members row for another user'
);

-- Nobody can add themselves to a Team without an invite
select pg_temp.as_user(current_setting('test.victim')::uuid);
select throws_ok(
  $$insert into public.team_members (team_id, user_id, role)
    values (
      current_setting('test.team')::uuid,
      current_setting('test.victim')::uuid,
      'contributor'::public.project_member_role
    )$$,
  '42501',
  null,
  'a user cannot add themselves to a team'
);

-- ...nor repoint an existing Member row to them
select pg_temp.as_user(current_setting('test.owner')::uuid);
select throws_ok(
  $$update public.team_members
    set user_id = current_setting('test.victim')::uuid
    where team_id = current_setting('test.team')::uuid
      and user_id = current_setting('test.puppet')::uuid$$,
  '42501',
  null,
  'owner cannot repoint a team_members row to another user'
);

-- Changing a Member's Role still works
select lives_ok(
  $$update public.team_members
    set role = 'manager'::public.project_member_role
    where team_id = current_setting('test.team')::uuid
      and user_id = current_setting('test.puppet')::uuid$$,
  'owner can still change a member role'
);

-- The harm the bug enabled: the victim's profile stays hidden from the Owner
select is(
  (select count(*)::integer from public.profiles
   where id = current_setting('test.victim')::uuid),
  0,
  'the victim profile is not visible to the owner'
);

-- Owner cannot hand the Team to a non-Member by a direct UPDATE
select pg_temp.as_user(current_setting('test.owner')::uuid);
select throws_ok(
  $$update public.teams
    set owner_id = current_setting('test.victim')::uuid
    where id = current_setting('test.team')::uuid$$,
  '42501',
  null,
  'owner cannot change owner_id directly'
);

-- ...nor through the RPC: the new Owner must already be a Member
select throws_ok(
  $$select public.transfer_team_ownership(
    current_setting('test.team')::uuid,
    current_setting('test.victim')::uuid
  )$$,
  'New owner must be a current team member',
  'transfer to a non-member is rejected'
);

-- Renaming the Team still works
update public.teams
set name = 'Acme Renamed'
where id = current_setting('test.team')::uuid;

set local role postgres;

select is(
  (select name from public.teams where id = current_setting('test.team')::uuid),
  'Acme Renamed',
  'owner can still rename the team'
);

select is(
  (select count(*)::integer from public.team_members
   where user_id = current_setting('test.victim')::uuid),
  0,
  'victim was not added to the team'
);

-- Transfer to an existing Member still works through the RPC
select pg_temp.as_user(current_setting('test.owner')::uuid);
select is(
  (select owner_id from public.transfer_team_ownership(
    current_setting('test.team')::uuid,
    current_setting('test.admin')::uuid
  )),
  current_setting('test.admin')::uuid,
  'transfer_team_ownership still moves ownership to a member'
);

select * from finish();
rollback;
