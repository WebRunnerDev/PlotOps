-- TASK-212: RLS reads Project and Team access once per statement, and the
-- Role helpers that read the tables are one query each instead of a chain of
-- helper calls.
--
-- Before, `tasks_select_member` called can_view_project(project_id) for every
-- row, and can_view_project was four security definer calls deep
-- (is_project_member -> project_team_id + is_team_member -> is_team_owner +
-- team_member_role_of). Security definer SQL functions are never inlined, so
-- a list of 2,500 Tasks made 10,000 calls and as many lookups in projects.
--
-- 1. The Role helpers keep their names, arguments and answers. The ones that
--    read the tables (is_team_member, has_team_role, can_view_project,
--    has_project_role, is_project_owner, project_member_role_of) are now one
--    query each and call no other helper. The rest stay one call to one of
--    those: can_manage_team_members -> has_team_role, can_manage_members ->
--    has_project_role, is_project_member -> can_view_project, and, untouched
--    here (20260803130716), can_edit_tasks / can_create_tasks ->
--    has_project_role and can_delete_tasks / can_manage_board ->
--    can_create_tasks -> has_project_role. auth.uid() is read through a
--    subquery, once per call.
--
--    The owner check (`t.owner_id = (select auth.uid())`) and the member
--    check (a team_members row for the caller) are written out in each
--    helper, not called as is_team_owner / is_project_owner /
--    is_team_member. This sets aside, on purpose, the AGENTS.md rule that a
--    check with a named helper is called by that name: calling it is the
--    chain of security definer calls, never inlined, that this migration
--    removes. What keeps the copies in step is
--    supabase/tests/rls_helpers_answer_by_role_test.sql, which pins every
--    helper's answer for each Role (Owner, Admin, Manager, Contributor,
--    Viewer, Outsider): a copy that drifts from the others fails there.
--    Change one copy, change them all.
-- 2. viewable_team_ids() / viewable_project_ids(): the Teams the caller owns
--    or belongs to, and their Projects. A SELECT policy filters by
--    `project_id in (select public.viewable_project_ids())`: an uncorrelated
--    subquery, run once per statement (a hashed SubPlan), not once per row.
--    `x in (set)` admits exactly the rows the per-row helper admitted (the
--    Role tests pin both against each other); write policies keep the per-row
--    Role helpers (can_edit_tasks, ...), which differ by Role.
-- 3. projects_select_member reads the new row's own team_id, never the
--    projects table: INSERT ... RETURNING checks the SELECT policy on a row
--    that a lookup in projects cannot see yet (20260917101500).
-- 4. auth.uid() through `(select auth.uid())` in the notifications and
--    task_watchers policies the advisor flags (auth_rls_initplan).
-- 5. tasks: the two permissive INSERT policies become one with the same
--    check: a root Task is Manager+ (can_create_tasks), a Subtask
--    Contributor+ (can_edit_tasks).

-- ---------------------------------------------------------------------------
-- 1. Role helpers: one query each
-- ---------------------------------------------------------------------------

create or replace function public.is_team_member(team_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.teams as t
      where t.id = team_uuid
        and t.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.team_members as m
      where m.team_id = team_uuid
        and m.user_id = (select auth.uid())
    );
$$;

create or replace function public.has_team_role(
  team_uuid uuid,
  allowed public.project_member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.teams as t
      where t.id = team_uuid
        and t.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.team_members as m
      where m.team_id = team_uuid
        and m.user_id = (select auth.uid())
        and m.role = any (allowed)
    );
$$;

create or replace function public.can_manage_team_members(team_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_team_role(
    team_uuid,
    array['admin'::public.project_member_role]
  );
$$;

create or replace function public.can_view_project(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.projects as p
      join public.teams as t on t.id = p.team_id
      where p.id = project_uuid
        and t.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.projects as p
      join public.team_members as m on m.team_id = p.team_id
      where p.id = project_uuid
        and m.user_id = (select auth.uid())
    );
$$;

-- Same answer as can_view_project: there is no separate Project membership.
create or replace function public.is_project_member(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_view_project(project_uuid);
$$;

create or replace function public.has_project_role(
  project_uuid uuid,
  allowed public.project_member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.projects as p
      join public.teams as t on t.id = p.team_id
      where p.id = project_uuid
        and t.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.projects as p
      join public.team_members as m on m.team_id = p.team_id
      where p.id = project_uuid
        and m.user_id = (select auth.uid())
        and m.role = any (allowed)
    );
$$;

create or replace function public.can_manage_members(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_project_role(
    project_uuid,
    array['admin'::public.project_member_role]
  );
$$;

create or replace function public.is_project_owner(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects as p
    join public.teams as t on t.id = p.team_id
    where p.id = project_uuid
      and t.owner_id = (select auth.uid())
  );
$$;

create or replace function public.project_member_role_of(project_uuid uuid)
returns public.project_member_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.projects as p
  join public.team_members as m on m.team_id = p.team_id
  where p.id = project_uuid
    and m.user_id = (select auth.uid())
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 2. The caller's Teams and Projects, for SELECT policies
-- ---------------------------------------------------------------------------

-- The Owner is never a team_members row (CONTEXT.md), so the two parts do
-- not overlap; `in (...)` would not mind if they did.
create or replace function public.viewable_team_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id
  from public.teams as t
  where t.owner_id = (select auth.uid())
  union all
  select m.team_id
  from public.team_members as m
  where m.user_id = (select auth.uid());
$$;

comment on function public.viewable_team_ids() is
  'Teams the caller owns or belongs to: the set is_team_member admits. For SELECT policies, as `team_id in (select public.viewable_team_ids())`, run once per statement.';

create or replace function public.viewable_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects as p
  where p.team_id in (select public.viewable_team_ids());
$$;

comment on function public.viewable_project_ids() is
  'Projects of the caller''s Teams: the set can_view_project admits. For SELECT policies, as `project_id in (select public.viewable_project_ids())`, run once per statement.';

revoke all on function public.viewable_team_ids() from public, anon;
revoke all on function public.viewable_project_ids() from public, anon;
grant execute on function public.viewable_team_ids() to authenticated, service_role;
grant execute on function public.viewable_project_ids() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2b. SELECT policies: the set once per statement
-- ---------------------------------------------------------------------------

alter policy "activity_log_select_member" on public.activity_log
  using (project_id in (select public.viewable_project_ids()));

alter policy "board_columns_select_member" on public.board_columns
  using (project_id in (select public.viewable_project_ids()));

alter policy "board_repositories_select_member" on public.board_repositories
  using (project_id in (select public.viewable_project_ids()));

alter policy "boards_select_member" on public.boards
  using (project_id in (select public.viewable_project_ids()));

alter policy "custom_field_definitions_select_member" on public.custom_field_definitions
  using (project_id in (select public.viewable_project_ids()));

alter policy "labels_select_member" on public.labels
  using (project_id in (select public.viewable_project_ids()));

alter policy "sprint_events_select" on public.sprint_events
  using (project_id in (select public.viewable_project_ids()));

alter policy "sprints_select" on public.sprints
  using (project_id in (select public.viewable_project_ids()));

alter policy "task_comments_select_member" on public.task_comments
  using (project_id in (select public.viewable_project_ids()));

alter policy "task_git_link_dismissals_select_member" on public.task_git_link_dismissals
  using (project_id in (select public.viewable_project_ids()));

alter policy "task_git_links_select_member" on public.task_git_links
  using (project_id in (select public.viewable_project_ids()));

alter policy "task_links_select_member" on public.task_links
  using (project_id in (select public.viewable_project_ids()));

alter policy "task_status_changes_select_member" on public.task_status_changes
  using (project_id in (select public.viewable_project_ids()));

alter policy "task_watchers_select_can_view_project" on public.task_watchers
  using (project_id in (select public.viewable_project_ids()));

alter policy "tasks_select_member" on public.tasks
  using (project_id in (select public.viewable_project_ids()));

alter policy "saved_filters_select" on public.saved_filters
  using (
    project_id in (select public.viewable_project_ids())
    and (
      visibility = 'team'
      or author_id = (select auth.uid())
    )
  );

alter policy "task_custom_field_values_select_member" on public.task_custom_field_values
  using (
    exists (
      select 1
      from public.tasks as t
      where t.id = task_custom_field_values.task_id
        and t.project_id in (select public.viewable_project_ids())
    )
  );

alter policy "task_labels_select_member" on public.task_labels
  using (
    exists (
      select 1
      from public.tasks as t
      where t.id = task_labels.task_id
        and t.project_id in (select public.viewable_project_ids())
    )
  );

-- 3. The row's own team_id: see the header.
alter policy "projects_select_member" on public.projects
  using (team_id in (select public.viewable_team_ids()));

alter policy "project_repositories_select_member" on public.project_repositories
  using (team_id in (select public.viewable_team_ids()));

alter policy "team_members_select" on public.team_members
  using (team_id in (select public.viewable_team_ids()));

alter policy "teams_select_member" on public.teams
  using (
    owner_id = (select auth.uid())
    or id in (select public.viewable_team_ids())
  );

alter policy "profiles_select_own_or_shared" on public.profiles
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.teams as t
      where t.owner_id = profiles.id
        and t.id in (select public.viewable_team_ids())
    )
    or exists (
      select 1
      from public.team_members as m
      where m.user_id = profiles.id
        and m.team_id in (select public.viewable_team_ids())
    )
  );

-- ---------------------------------------------------------------------------
-- 4. auth.uid() once per statement
-- ---------------------------------------------------------------------------

alter policy "notifications_select_recipient_only" on public.notifications
  using (recipient_id = (select auth.uid()));

alter policy "notifications_update_recipient_only" on public.notifications
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

alter policy "task_watchers_update_self_only" on public.task_watchers
  using (
    user_id = (select auth.uid())
    and public.can_view_project(project_id)
    and exists (
      select 1
      from public.tasks as t
      where t.id = task_watchers.task_id
        and t.project_id = task_watchers.project_id
    )
  )
  with check (
    user_id = (select auth.uid())
    and public.can_view_project(project_id)
    and exists (
      select 1
      from public.tasks as t
      where t.id = task_watchers.task_id
        and t.project_id = task_watchers.project_id
    )
  );

-- ---------------------------------------------------------------------------
-- 5. tasks: one permissive INSERT policy
-- ---------------------------------------------------------------------------

drop policy if exists "tasks_insert_managers" on public.tasks;
drop policy if exists "tasks_insert_subtasks" on public.tasks;

create policy "tasks_insert"
  on public.tasks
  for insert
  to authenticated
  with check (
    (parent_id is null and public.can_create_tasks(project_id))
    or (parent_id is not null and public.can_edit_tasks(project_id))
  );
