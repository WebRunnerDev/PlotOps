-- STORY-329: Saved filters — a named List query of one Project (CONTEXT.md,
-- Saved filter).
--
--   saved_filters   one row per Saved filter: its Project, author, name,
--                   who sees it (personal or team) and the List query.
--
-- Who may do what (RLS + the trigger below):
-- - Any Role, Viewer included, creates a personal Saved filter; only its
--   author sees, edits and deletes it.
-- - A team Saved filter is seen by every Member of the Project's Team.
--   Sharing one with the Team (insert as team, or personal → team) is
--   Contributor+. Editing and deleting it is its author or Manager+.
-- - Only the author changes who sees a Saved filter: a Manager+ turning
--   someone's team filter personal would hand it back out of everyone's sight.
-- - A Role check on `visibility` fires `before insert or update of` it (an
--   RLS INSERT policy and the INSERT grant never check the column).
-- - author_id is never written by the app: it is the inserting user. project_id
--   is set on insert only and never updated: a Saved filter never moves
--   (column grants).
--
-- `query` is the List query as the List URL writes it: an object with only
-- the string keys `c`, `cols`, `comments`, `sort`, `text`
-- (src/features/list/lib/list-query.ts, ListSearch). The client writes `c`,
-- `cols` and `sort` even when they equal the List's default, so a later change
-- of that default does not change a saved query. It holds at most 8 KiB as
-- stored text (`octet_length(query::text)`, 23514).
--
-- Names are trimmed, 1–80 characters, unique per Project among team filters
-- and per author per Project among personal ones (case-insensitive).
-- Cap: 50 team Saved filters per Project, and 50 personal ones per author per
-- Project; P0001 with hint `saved_filters_cap`, as the Project cap
-- (20260925120000_membership_and_project_caps.sql). The Guest twin
-- (src/features/list/api/guest-saved-filters.ts) applies the same rules.

create or replace function public.saved_filter_query_is_valid(p_query jsonb)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select jsonb_typeof(p_query) = 'object'
    and (p_query - array['c', 'cols', 'comments', 'sort', 'text']) = '{}'::jsonb
    and not exists (
      select 1
      from jsonb_each(p_query) as entry
      where jsonb_typeof(entry.value) <> 'string'
    );
$$;

revoke all on function public.saved_filter_query_is_valid(jsonb) from public;
revoke all on function public.saved_filter_query_is_valid(jsonb) from anon;
grant execute on function public.saved_filter_query_is_valid(jsonb) to authenticated;

create table public.saved_filters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Null once the author's account is gone: a team filter stays the Team's.
  author_id uuid references auth.users (id) on delete set null default auth.uid(),
  name text not null,
  visibility text not null default 'personal',
  query jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_filters_visibility_known check (visibility in ('personal', 'team')),
  constraint saved_filters_name_trimmed check (
    name = btrim(name) and char_length(name) between 1 and 80
  ),
  constraint saved_filters_query_shape check (
    public.saved_filter_query_is_valid(query) and octet_length(query::text) <= 8192
  )
);

create unique index saved_filters_team_name_unique
  on public.saved_filters (project_id, lower(name))
  where visibility = 'team';

create unique index saved_filters_personal_name_unique
  on public.saved_filters (project_id, author_id, lower(name))
  where visibility = 'personal';

create index saved_filters_author_id_idx on public.saved_filters (author_id);

create or replace function public.saved_filters_cap()
returns integer
language sql
immutable
security invoker
set search_path = ''
as $$ select 50 $$;

revoke all on function public.saved_filters_cap() from public;
revoke all on function public.saved_filters_cap() from anon;
grant execute on function public.saved_filters_cap() to authenticated;

-- Role checks on `visibility`, and the cap. Security definer: the cap counts
-- personal filters of the author that RLS would also show, but team filters
-- of the whole Project are counted whatever the caller can read.
create or replace function public.saved_filters_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if tg_op = 'UPDATE' and new.visibility is distinct from old.visibility then
    if old.author_id is distinct from (select auth.uid()) then
      raise exception 'Only the author of a Saved filter can change who sees it'
        using errcode = '42501';
    end if;
  end if;

  if new.visibility = 'team'
    and (tg_op = 'INSERT' or old.visibility is distinct from 'team') then
    if not public.can_edit_tasks(new.project_id) then
      raise exception 'Only Contributor+ can share a Saved filter with the Team'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' or new.visibility is distinct from old.visibility then
    -- One counter per scope: serialise inserts into it.
    perform pg_advisory_xact_lock(
      hashtextextended(
        'saved_filters:' || new.project_id::text || ':'
          || case when new.visibility = 'team' then 'team' else coalesce(new.author_id::text, '') end,
        0
      )
    );
    select count(*) into v_count
    from public.saved_filters as f
    where f.project_id = new.project_id
      and f.visibility = new.visibility
      and (new.visibility = 'team' or f.author_id is not distinct from new.author_id);
    if v_count >= public.saved_filters_cap() then
      if new.visibility = 'team' then
        raise exception 'A Project holds at most % team Saved filters', public.saved_filters_cap()
          using errcode = 'P0001', hint = 'saved_filters_cap';
      end if;
      raise exception 'You hold at most % personal Saved filters in a Project', public.saved_filters_cap()
        using errcode = 'P0001', hint = 'saved_filters_cap';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.saved_filters_guard() from public;
revoke all on function public.saved_filters_guard() from anon;
revoke all on function public.saved_filters_guard() from authenticated;

create trigger saved_filters_guard
  before insert or update of visibility on public.saved_filters
  for each row
  execute function public.saved_filters_guard();

create or replace function public.set_saved_filters_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_saved_filters_updated_at() from public;
revoke all on function public.set_saved_filters_updated_at() from anon;

create trigger saved_filters_set_updated_at
  before update on public.saved_filters
  for each row
  execute function public.set_saved_filters_updated_at();

alter table public.saved_filters enable row level security;

create policy saved_filters_select
  on public.saved_filters for select to authenticated
  using (
    public.can_view_project(project_id)
    and (visibility = 'team' or author_id = (select auth.uid()))
  );

create policy saved_filters_insert_own
  on public.saved_filters for insert to authenticated
  with check (
    public.can_view_project(project_id)
    and author_id = (select auth.uid())
  );

create policy saved_filters_update_author_or_manager
  on public.saved_filters for update to authenticated
  using (
    public.can_view_project(project_id)
    and (
      author_id = (select auth.uid())
      or (visibility = 'team' and public.can_create_tasks(project_id))
    )
  )
  with check (public.can_view_project(project_id));

create policy saved_filters_delete_author_or_manager
  on public.saved_filters for delete to authenticated
  using (
    public.can_view_project(project_id)
    and (
      author_id = (select auth.uid())
      or (visibility = 'team' and public.can_create_tasks(project_id))
    )
  );

revoke all on public.saved_filters from anon, authenticated;
grant select, delete on public.saved_filters to authenticated;
grant insert (project_id, name, visibility, query) on public.saved_filters to authenticated;
grant update (name, visibility, query) on public.saved_filters to authenticated;
grant select, insert, update, delete on public.saved_filters to service_role;
