-- TASK-341: a Project moves to another Team (CONTEXT.md, Project).
--
-- Who: the Owner of the Project's Team, when they are also the Owner or an
-- Admin of the target Team. Everything keyed by the Project goes with it —
-- Boards, Tasks (keys unchanged: they are unique per Project), Sprints,
-- Labels, Custom fields, Saved filters, Repositories and Git links. Only two
-- rows carry the Team: `projects.team_id` and the denormalised
-- `project_repositories.team_id`; both are rewritten here.
--
-- Refused when (P0001, hint for the app):
--   * the target Team already holds `team_projects_cap()` Projects
--     (hint `team_projects_cap`). `team_projects_cap` fires BEFORE INSERT on
--     projects only, so the move counts itself. Both lock the Team row
--     (`for no key update`) before counting, so a new Project and a move into
--     the same Team wait for each other instead of both passing at 9;
--   * a GitHub repository of the Project is already linked to another Project
--     of the target Team (hint `project_move_repository_taken`): one
--     Repository per GitHub repository per Team (ADR 0035). A link made
--     between the check and the move gets the same refusal.
-- Refused with 42501 and hint `project_move_target_admin` when the caller is
-- not the Owner or an Admin of the target Team, and hint
-- `project_move_source_owner` when they are not the Owner of the Project's
-- Team (either may have changed since the list was read).
-- A slug the target Team already uses is not a refusal: the moved Project
-- takes the first free `<slug>-2`, `<slug>-3`, … (`projects_team_slug_unique`).
-- Its address changes with it: old links to `/projects/<slug>/…` may open the
-- target Team's Project of that slug. The list reports the slug per Team, so
-- the confirm names the new address.
--
-- People who are not in the target Team (not its Owner, no team_members row):
--   * stay Assignee / Author of the Project's Tasks until the field is changed,
--     as when they leave a Team (`tasks_validate_people` checks only a value
--     being set);
--   * lose their Watches on the Project's Tasks and their personal Saved
--     filters of the Project. Team Saved filters stay with the Project.
-- Notifications already sent stay, as when someone leaves a Team.
--
--   * `list_project_move_targets` — the Teams the caller may move the Project
--     to, with what would refuse the move and who would lose access. The
--     Project settings screen reads it to show the reason before the click.
--   * `move_project_to_team` — the move itself; checks the same rules.
--   * `projects_keys_immutable` (20261201140000) now lets `team_id` change
--     only inside `move_project_to_team`, which marks the Project in the
--     transaction-local setting `plotops.moving_project`. Clients cannot set
--     it: PostgREST runs no SQL but the exposed functions.

-- ---------------------------------------------------------------------------
-- Guard: team_id changes only through move_project_to_team
-- ---------------------------------------------------------------------------

create or replace function public.projects_team_id_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.team_id is distinct from old.team_id
     and coalesce(current_setting('plotops.moving_project', true), '')
       <> old.id::text then
    raise exception 'projects.team_id cannot be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.projects_team_id_guard() from public, anon, authenticated;

drop trigger if exists projects_keys_immutable on public.projects;
create trigger projects_keys_immutable
  before update of team_id on public.projects
  for each row
  execute function public.projects_team_id_guard();

-- ---------------------------------------------------------------------------
-- Project cap (20260925120000): lock the Team row before counting
-- ---------------------------------------------------------------------------

-- Same check as before; the lock makes concurrent creations and moves into
-- the Team count one after another. `no key update` does not wait on the
-- key-share locks that inserts of rows referencing the Team take.
create or replace function public.assert_team_projects_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap integer := public.team_projects_cap();
  v_count integer;
begin
  perform 1 from public.teams as t where t.id = new.team_id for no key update;

  select count(*)::integer
  into v_count
  from public.projects as p
  where p.team_id = new.team_id;

  if v_count >= v_cap then
    raise exception 'A Team may hold at most % Projects', v_cap
      using errcode = 'P0001', hint = 'team_projects_cap';
  end if;

  return new;
end;
$$;

revoke all on function public.assert_team_projects_cap() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Shared rules
-- ---------------------------------------------------------------------------

-- GitHub repositories of the Project already linked to another Project of the
-- Team, by full name. Internal: no execute for clients.
create or replace function public.project_move_taken_repositories(
  p_project_id uuid,
  p_team_id uuid
)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.github_full_name order by r.github_full_name), '{}'::text[])
  from public.project_repositories as r
  where r.project_id = p_project_id
    and exists (
      select 1
      from public.project_repositories as other
      where other.team_id = p_team_id
        and other.project_id <> p_project_id
        and other.github_repo_id = r.github_repo_id
    );
$$;

revoke all on function public.project_move_taken_repositories(uuid, uuid) from public, anon, authenticated;

-- People of the source Team (Owner and Members) who are not in the target
-- Team. Internal: no execute for clients.
create or replace function public.project_move_leaving_people(
  p_source_team_id uuid,
  p_target_team_id uuid
)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(people.user_id order by people.user_id), '{}'::uuid[])
  from (
    select t.owner_id as user_id
    from public.teams as t
    where t.id = p_source_team_id
    union
    select m.user_id
    from public.team_members as m
    where m.team_id = p_source_team_id
  ) as people
  where not exists (
      select 1 from public.teams as t
      where t.id = p_target_team_id and t.owner_id = people.user_id
    )
    and not exists (
      select 1 from public.team_members as m
      where m.team_id = p_target_team_id and m.user_id = people.user_id
    );
$$;

revoke all on function public.project_move_leaving_people(uuid, uuid) from public, anon, authenticated;

-- The slug the Project takes in the Team: its own, or the first free
-- `<slug>-2`, `<slug>-3`, …. Internal: no execute for clients.
create or replace function public.project_move_free_slug(
  p_slug text,
  p_team_id uuid
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_slug text := p_slug;
  v_suffix integer := 1;
begin
  while exists (
    select 1
    from public.projects as p
    where p.team_id = p_team_id
      and p.slug = v_slug
  ) loop
    v_suffix := v_suffix + 1;
    v_slug := p_slug || '-' || v_suffix;
  end loop;
  return v_slug;
end;
$$;

revoke all on function public.project_move_free_slug(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- list_project_move_targets
-- ---------------------------------------------------------------------------

-- Teams the caller may move the Project to: every other Team they own or are
-- an Admin of (`can_manage_team_members`, the check the move makes). Per Team: its Project count, the Project's GitHub repositories
-- it already links elsewhere, the people of the Project's Team who are not
-- in it, and the slug the Project would take there. Only the Owner of the
-- Project's Team may ask.
create or replace function public.list_project_move_targets(p_project_id uuid)
returns table (
  team_id uuid,
  team_name text,
  project_count integer,
  taken_repositories text[],
  leaving_user_ids uuid[],
  new_slug text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_source_team uuid;
  v_slug text;
begin
  select p.team_id, p.slug into v_source_team, v_slug
  from public.projects as p
  where p.id = p_project_id;

  if v_source_team is null then
    raise exception 'Project not found'
      using errcode = 'P0002';
  end if;

  if not public.is_team_owner(v_source_team) then
    raise exception 'Only the Owner can move a Project'
      using errcode = '42501';
  end if;

  return query
  select
    t.id,
    t.name,
    (select count(*)::integer from public.projects as p where p.team_id = t.id),
    public.project_move_taken_repositories(p_project_id, t.id),
    public.project_move_leaving_people(v_source_team, t.id),
    public.project_move_free_slug(v_slug, t.id)
  from public.teams as t
  where t.id <> v_source_team
    and public.can_manage_team_members(t.id)
  order by lower(t.name), t.id;
end;
$$;

revoke all on function public.list_project_move_targets(uuid) from public, anon;
grant execute on function public.list_project_move_targets(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- move_project_to_team
-- ---------------------------------------------------------------------------

create or replace function public.move_project_to_team(
  p_project_id uuid,
  p_target_team_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_cap integer := public.team_projects_cap();
  v_count integer;
  v_taken text[];
  v_slug text;
  v_constraint text;
begin
  select * into v_project
  from public.projects as p
  where p.id = p_project_id
  for update;

  if not found then
    raise exception 'Project not found'
      using errcode = 'P0002';
  end if;

  if not public.is_team_owner(v_project.team_id) then
    raise exception 'Only the Owner can move a Project'
      using errcode = '42501', hint = 'project_move_source_owner';
  end if;

  if v_project.team_id = p_target_team_id then
    raise exception 'The Project is already in this Team'
      using errcode = '22023';
  end if;

  -- can_manage_team_members: the Owner or an Admin; false for a Team that
  -- does not exist.
  if public.can_manage_team_members(p_target_team_id) is not true then
    raise exception 'Only Admin+ of the target Team can move a Project into it'
      using errcode = '42501', hint = 'project_move_target_admin';
  end if;

  -- The lock `assert_team_projects_cap` takes on a new Project: moves and
  -- creations into this Team count one after another.
  perform 1 from public.teams as t where t.id = p_target_team_id for no key update;

  select count(*)::integer into v_count
  from public.projects as p
  where p.team_id = p_target_team_id;

  if v_count >= v_cap then
    raise exception 'A Team may hold at most % Projects', v_cap
      using errcode = 'P0001', hint = 'team_projects_cap';
  end if;

  v_taken := public.project_move_taken_repositories(p_project_id, p_target_team_id);
  if cardinality(v_taken) > 0 then
    raise exception 'Already linked to another Project of the target Team: %',
      array_to_string(v_taken, ', ')
      using errcode = 'P0001', hint = 'project_move_repository_taken';
  end if;

  v_slug := public.project_move_free_slug(v_project.slug, p_target_team_id);

  perform set_config('plotops.moving_project', p_project_id::text, true);

  update public.projects as p
  set team_id = p_target_team_id,
      slug = v_slug
  where p.id = p_project_id;

  perform set_config('plotops.moving_project', '', true);

  -- A link made in the target Team after the check above hits the
  -- one-Repository-per-GitHub-repository rule here: the same refusal.
  begin
    update public.project_repositories as r
    set team_id = p_target_team_id
    where r.project_id = p_project_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'project_repositories_team_github_repo_unique' then
      raise;
    end if;
    raise exception 'Already linked to another Project of the target Team: %',
      array_to_string(
        public.project_move_taken_repositories(p_project_id, p_target_team_id), ', '
      )
      using errcode = 'P0001', hint = 'project_move_repository_taken';
  end;

  -- is_project_participant now answers for the target Team.
  delete from public.task_watchers as tw
  where tw.project_id = p_project_id
    and not public.is_project_participant(p_project_id, tw.user_id);

  delete from public.saved_filters as f
  where f.project_id = p_project_id
    and f.visibility = 'personal'
    and not public.is_project_participant(p_project_id, f.author_id);
end;
$$;

revoke all on function public.move_project_to_team(uuid, uuid) from public, anon;
grant execute on function public.move_project_to_team(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
