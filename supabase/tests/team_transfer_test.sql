-- Transfer Team ownership RPC
-- #442 DB-6: the new Owner keeps their Watches; removing a Member still clears theirs.
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

select set_config('test.owner', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
select set_config('test.member', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
select set_config('test.outsider', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
select set_config('test.leaver', 'dddddddd-dddd-dddd-dddd-dddddddddddd', true);
select set_config('test.project', '22222222-2222-2222-2222-222222222222', true);
select set_config('test.task_watched', '33333333-3333-3333-3333-333333333331', true);
select set_config('test.task_unwatched', '33333333-3333-3333-3333-333333333332', true);

set local role postgres;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  (current_setting('test.owner')::uuid, 'authenticated', 'authenticated', 'owner@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.member')::uuid, 'authenticated', 'authenticated', 'member@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.outsider')::uuid, 'authenticated', 'authenticated', 'out@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  (current_setting('test.leaver')::uuid, 'authenticated', 'authenticated', 'leaver@test.com', crypt('x', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username)
values
  (current_setting('test.owner')::uuid, 'owner'),
  (current_setting('test.member')::uuid, 'member'),
  (current_setting('test.outsider')::uuid, 'outsider'),
  (current_setting('test.leaver')::uuid, 'leaver')
on conflict (id) do nothing;

insert into public.teams (id, owner_id, name)
values ('11111111-1111-1111-1111-111111111111', current_setting('test.owner')::uuid, 'Acme')
on conflict (id) do nothing;

insert into public.team_members (team_id, user_id, role)
values
  (
    '11111111-1111-1111-1111-111111111111',
    current_setting('test.member')::uuid,
    'manager'::public.project_member_role
  ),
  (
    '11111111-1111-1111-1111-111111111111',
    current_setting('test.leaver')::uuid,
    'contributor'::public.project_member_role
  )
on conflict (team_id, user_id) do nothing;

-- Watches of the future Owner: one Task they Watch, and one Task they are the
-- Author of but have Unwatched (sticky Unwatch: no row while they stay Author).
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  '11111111-1111-1111-1111-111111111111',
  'Transfer Fixture',
  'transfer-fixture'
);

insert into public.tasks (id, project_id, board_id, title, status, position, author_id, task_type)
select v.id, p.id, b.id, v.title, 'todo', v.pos, v.author_id, 'task'
from public.projects as p
join lateral (
  select b.id from public.boards as b where b.project_id = p.id limit 1
) as b on true
cross join (
  values
    (current_setting('test.task_watched')::uuid, 'Watched', 0, current_setting('test.owner')::uuid),
    (current_setting('test.task_unwatched')::uuid, 'Unwatched', 1, current_setting('test.member')::uuid)
) as v (id, title, pos, author_id)
where p.id = current_setting('test.project')::uuid;

insert into public.task_watchers (task_id, project_id, user_id)
values
  (current_setting('test.task_watched')::uuid, current_setting('test.project')::uuid, current_setting('test.member')::uuid),
  (current_setting('test.task_watched')::uuid, current_setting('test.project')::uuid, current_setting('test.leaver')::uuid)
on conflict do nothing;

delete from public.task_watchers
where task_id = current_setting('test.task_unwatched')::uuid
  and user_id = current_setting('test.member')::uuid;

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

-- Non-owner cannot transfer
select pg_temp.as_user(current_setting('test.member')::uuid);
select throws_ok(
  $$select public.transfer_team_ownership(
    '11111111-1111-1111-1111-111111111111'::uuid,
    current_setting('test.member')::uuid
  )$$,
  'Only the Owner can transfer ownership',
  'non-owner cannot transfer'
);

-- Owner transfers to member
select pg_temp.as_user(current_setting('test.owner')::uuid);
select is(
  (select owner_id from public.transfer_team_ownership(
    '11111111-1111-1111-1111-111111111111'::uuid,
    current_setting('test.member')::uuid
  )),
  current_setting('test.member')::uuid,
  'owner can transfer to current member'
);

select is(
  (select role from public.team_members
   where team_id = '11111111-1111-1111-1111-111111111111'
     and user_id = current_setting('test.owner')::uuid),
  'admin'::public.project_member_role,
  'former owner becomes admin member'
);

select set_config('request.jwt.claim.sub', current_setting('test.member'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.member'), 'role', 'authenticated')::text, true);

select ok(
  exists (
    select 1 from public.task_watchers
    where task_id = current_setting('test.task_watched')::uuid
      and user_id = current_setting('test.member')::uuid
  ),
  'the new Owner keeps their Watches after the transfer'
);

select ok(
  not exists (
    select 1 from public.task_watchers
    where task_id = current_setting('test.task_unwatched')::uuid
      and user_id = current_setting('test.member')::uuid
  ),
  'the new Owner''s sticky Unwatch survives the transfer (no Watch is re-created)'
);

-- Removing a Member still clears their Watches.
select lives_ok(
  format(
    'delete from public.team_members where team_id = %L::uuid and user_id = %L::uuid',
    '11111111-1111-1111-1111-111111111111',
    current_setting('test.leaver')
  ),
  'the new Owner can remove a Member'
);

set local role postgres;

select is(
  (
    select count(*)::integer from public.task_watchers
    where user_id = current_setting('test.leaver')::uuid
  ),
  0,
  'a removed Member loses their Watches'
);

select * from finish();
rollback;
