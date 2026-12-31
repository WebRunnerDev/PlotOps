-- TASK-379: the GitHub App token pair of a user, kept on the server so GitHub
-- stays connected after the browser closes or the user signs out (ADR 0044).
--
-- Written and read only by the `github-token-refresh` Edge Function with the
-- service role. `encrypted_pair` is AES-256-GCM ciphertext; the key exists
-- only in the Edge Function secrets, so a dump of this table opens nothing.
--
-- `identity_id` references the linked GitHub identity. Disconnecting GitHub
-- (`unlinkIdentity`, browser → Supabase Auth, no PlotOps code involved) or
-- deleting the account deletes the identity, and the pair goes with it. The
-- same key refuses a write that arrives after the identity is gone.
--
-- A refresh token works once, so one caller at a time may refresh. No
-- transaction stays open over the call to GitHub: the caller claims the row by
-- replacing `version` and setting `refresh_lease_until`, and every later write
-- names the `version` it saw. A writer whose version is gone changes nothing.

create table public.github_user_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  identity_id uuid not null unique
    references auth.identities (id) on delete cascade,
  encrypted_pair text not null
    constraint github_user_tokens_pair_is_encrypted
    check (encrypted_pair like 'v1.%'),
  access_expires_at timestamptz not null,
  -- The access token was checked against `identity_id` with GET /user.
  owner_verified boolean not null,
  version uuid not null default gen_random_uuid(),
  refresh_lease_until timestamptz,
  updated_at timestamptz not null default now()
);

comment on table public.github_user_tokens is
  'Encrypted GitHub App token pairs; service role only (ADR 0044).';

-- No policy on purpose: no client role reads or writes this table.
alter table public.github_user_tokens enable row level security;

revoke all on table public.github_user_tokens
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.github_user_tokens
  to service_role;
