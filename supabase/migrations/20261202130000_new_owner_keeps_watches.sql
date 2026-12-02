-- #442 DB-6: a Team ownership transfer no longer deletes the new Owner's Watches.
--
-- The Owner is not a team_members row, so transfer_team_ownership deletes the
-- new Owner's Member row. task_watchers_cleanup_on_team_members_delete, an AFTER
-- DELETE trigger on team_members, read that delete as "the user left the Team"
-- and deleted every Watch the user had on the Team's Tasks. A Watch the user set
-- by hand was lost. A Task they had Unwatched while Author or Assignee could not
-- be told apart from one they never watched.
--
-- Now:
--   * the cleanup trigger skips a row whose user is the Team's Owner. That user
--     has not left the Team: they hold it through teams.owner_id;
--   * transfer_team_ownership moves teams.owner_id before it deletes the new
--     Owner's Member row, so the trigger sees them as the Owner. The former
--     Owner's Admin row is still inserted first, while teams.owner_id points at
--     them, which keeps the joined-Team cap exemption (assert_team_memberships_cap).
-- A Member who leaves or is removed still loses their Watches, as before.

create or replace function public.task_watchers_cleanup_on_team_members_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.teams as t
    where t.id = old.team_id
      and t.owner_id = old.user_id
  ) then
    return old;
  end if;

  delete from public.task_watchers as tw
  using public.projects as p
  where p.team_id = old.team_id
    and tw.project_id = p.id
    and tw.user_id = old.user_id;
  return old;
end;
$$;

create or replace function public.transfer_team_ownership(
  p_team_id uuid,
  p_new_owner_id uuid
)
returns public.teams
language plpgsql
security definer
set search_path = ''
as $$
declare
  team public.teams;
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  select * into team
  from public.teams as t
  where t.id = p_team_id
  for update;

  if team.id is null then
    raise exception 'Team not found';
  end if;

  if team.owner_id is distinct from caller then
    raise exception 'Only the owner can transfer ownership';
  end if;

  if p_new_owner_id is null then
    raise exception 'New owner is required';
  end if;

  if p_new_owner_id = caller then
    raise exception 'Already the owner';
  end if;

  if not exists (
    select 1
    from public.team_members as m
    where m.team_id = p_team_id
      and m.user_id = p_new_owner_id
  ) then
    raise exception 'New owner must be a current team member';
  end if;

  if not exists (
    select 1 from public.profiles as pr where pr.id = p_new_owner_id
  ) then
    raise exception 'User profile not found';
  end if;

  -- While teams.owner_id is still the caller: exempt from the joined-Team cap.
  insert into public.team_members (team_id, user_id, role)
  values (p_team_id, caller, 'admin'::public.project_member_role)
  on conflict (team_id, user_id) do update
    set role = excluded.role;

  update public.teams
  set owner_id = p_new_owner_id
  where id = p_team_id
  returning * into team;

  -- After the move: the Watch cleanup trigger sees the new Owner and skips.
  delete from public.team_members
  where team_id = p_team_id
    and user_id = p_new_owner_id;

  return team;
end;
$$;
