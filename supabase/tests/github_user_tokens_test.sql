-- TASK-379: the stored GitHub token pair is out of reach of client roles and
-- goes away with the GitHub identity or the account (ADR 0044).
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

-- One user, whose pair stays throughout, under a name for each of its cases.
select set_config('test.plain_pair_user', 'a3790000-0000-4000-8000-000000000003', true);
select set_config('test.signed_in_owner', 'a3790000-0000-4000-8000-000000000003', true);
select set_config('test.signed_in_owner_identity', 'b3790000-0000-4000-8000-000000000003', true);
select set_config('test.anon_target', 'a3790000-0000-4000-8000-000000000003', true);
select set_config('test.anon_target_identity', 'b3790000-0000-4000-8000-000000000003', true);
select set_config('test.untouched_user', 'a3790000-0000-4000-8000-000000000003', true);

insert into auth.users (id, email)
values
  ('a3790000-0000-4000-8000-000000000001', 'gh-unlinks@example.test'),
  ('a3790000-0000-4000-8000-000000000002', 'gh-deletes@example.test'),
  ('a3790000-0000-4000-8000-000000000003', 'gh-keeps@example.test');

insert into auth.identities (id, user_id, provider, provider_id, identity_data)
select
  ('b3790000-0000-4000-8000-00000000000' || n)::uuid,
  ('a3790000-0000-4000-8000-00000000000' || n)::uuid,
  'github',
  '99379000' || n,
  '{}'::jsonb
from generate_series(1, 3) as n;

-- The first user also has a Google identity, so GitHub can be unlinked.
insert into auth.identities (id, user_id, provider, provider_id, identity_data)
values (
  'b3790000-0000-4000-8000-000000000009',
  'a3790000-0000-4000-8000-000000000001',
  'google', '993790009', '{}'
);

set local role service_role;
select lives_ok(
  $$
  insert into public.github_user_tokens
    (user_id, identity_id, encrypted_pair, access_expires_at, owner_verified)
  select
    ('a3790000-0000-4000-8000-00000000000' || n)::uuid,
    ('b3790000-0000-4000-8000-00000000000' || n)::uuid,
    'v1.ciphertext', now() + interval '8 hours', true
  from generate_series(1, 3) as n
  $$,
  'service_role stores a pair for a linked GitHub identity'
);
select throws_ok(
  $$
  update public.github_user_tokens set encrypted_pair = 'ghr_plain'
  where user_id = current_setting('test.plain_pair_user')::uuid
  $$,
  '23514', null,
  'a pair that is not ciphertext is refused'
);
reset role;

-- Client roles, signed in as the owner of the row.
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', current_setting('test.signed_in_owner'), 'role', 'authenticated'
  )::text,
  true
);

set local role authenticated;
select throws_ok(
  'select * from public.github_user_tokens',
  '42501', null, 'authenticated cannot read stored pairs, its own included'
);
select throws_ok(
  $$
  insert into public.github_user_tokens
    (user_id, identity_id, encrypted_pair, access_expires_at, owner_verified)
  values (
    current_setting('test.signed_in_owner')::uuid,
    current_setting('test.signed_in_owner_identity')::uuid, 'v1.x', now(), true
  )
  $$,
  '42501', null, 'authenticated cannot insert a pair'
);
select throws_ok(
  'update public.github_user_tokens set owner_verified = true',
  '42501', null, 'authenticated cannot update a pair'
);
select throws_ok(
  'delete from public.github_user_tokens',
  '42501', null, 'authenticated cannot delete a pair'
);
reset role;

set local role anon;
select throws_ok(
  'select * from public.github_user_tokens',
  '42501', null, 'anon cannot read stored pairs'
);
select throws_ok(
  $$
  insert into public.github_user_tokens
    (user_id, identity_id, encrypted_pair, access_expires_at, owner_verified)
  values (
    current_setting('test.anon_target')::uuid,
    current_setting('test.anon_target_identity')::uuid, 'v1.x', now(), true
  )
  $$,
  '42501', null, 'anon cannot insert a pair'
);
select throws_ok(
  'update public.github_user_tokens set owner_verified = true',
  '42501', null, 'anon cannot update a pair'
);
select throws_ok(
  'delete from public.github_user_tokens',
  '42501', null, 'anon cannot delete a pair'
);
reset role;

select ok(
  (select relrowsecurity from pg_class
   where oid = 'public.github_user_tokens'::regclass),
  'RLS is on, so a later grant alone exposes nothing'
);
select is_empty(
  $$
  select policyname from pg_policies
  where schemaname = 'public' and tablename = 'github_user_tokens'
  $$,
  'no policy lets a client role in'
);

-- What Supabase Auth runs for unlinkIdentity and for an account deletion.
delete from auth.identities where id = 'b3790000-0000-4000-8000-000000000001';
select is_empty(
  $$
  select 1 from public.github_user_tokens
  where user_id = 'a3790000-0000-4000-8000-000000000001'
  $$,
  'unlinking GitHub deletes the stored pair while the account stays'
);
select throws_ok(
  $$
  insert into public.github_user_tokens
    (user_id, identity_id, encrypted_pair, access_expires_at, owner_verified)
  values (
    'a3790000-0000-4000-8000-000000000001',
    'b3790000-0000-4000-8000-000000000001', 'v1.late', now(), true
  )
  $$,
  '23503', null, 'a save that arrives after the unlink is refused'
);

delete from auth.users where id = 'a3790000-0000-4000-8000-000000000002';
select is_empty(
  $$
  select 1 from public.github_user_tokens
  where user_id = 'a3790000-0000-4000-8000-000000000002'
  $$,
  'deleting the account deletes the stored pair'
);

select isnt_empty(
  $$
  select 1 from public.github_user_tokens
  where user_id = current_setting('test.untouched_user')::uuid
  $$,
  'another user''s pair stays'
);

select * from finish();
rollback;
