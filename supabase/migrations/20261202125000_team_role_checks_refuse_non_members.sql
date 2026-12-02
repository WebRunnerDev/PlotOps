-- BUG-181: two security definer functions let a user outside the Team through
-- their Role check.
--
-- The Role helpers answer NULL, not false, for a user outside the Team:
-- has_team_role and can_manage_team_members compute
--   is_team_owner(team) or team_member_role_of(team) = <role(s)>
-- and team_member_role_of is NULL for a non-member, so `false or NULL` is NULL.
-- Every helper built on them inherits it (can_edit_tasks, can_manage_board, ...).
-- In plpgsql `if not NULL` does not raise. Security invoker functions are still
-- safe, because RLS hides the row from that user before the check. Two
-- security definer functions were not:
--
--   * confirm_team_invite: a user outside the Team could claim an email Invite
--     addressed to someone else (claim_team_invite) and then confirm their own
--     claim. They joined the Team with the Invite's Role (any but Admin) without
--     an Owner or Admin;
--   * record_task_activity (granted to authenticated, because the security
--     invoker Task RPCs call it): a user outside the Team could call it directly
--     and write Activity entries into any Task whose id they knew.
--
-- Both now check `helper(...) is not true`. The bodies are otherwise those of
-- 20261125120000 and 20261130160000.
--
-- The helpers themselves still answer NULL. Making them answer false would also
-- refuse every caller with no auth.uid() (postgres, service_role) that the
-- security invoker guard triggers let through today on NULL, such as
-- tasks_archive_guard and tasks_sprint_insert_guard. That needs its own audit
-- of the service_role paths.

create or replace function public.confirm_team_invite(
  p_invite_id uuid,
  p_user_id uuid
)
returns public.team_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.team_invites;
  member public.team_members;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  select * into invite
  from public.team_invites as i
  where i.id = p_invite_id
  for update;

  if invite.id is null then
    raise exception 'Invite not found';
  end if;

  if invite.kind = 'open' then
    raise exception 'Open invites cannot be confirmed';
  end if;

  -- NULL, not false, for a user outside the Team.
  if public.can_manage_team_members(invite.team_id) is not true then
    raise exception 'Not allowed to confirm invites';
  end if;

  if invite.role = 'admin'::public.project_member_role
     and not public.is_team_owner(invite.team_id) then
    raise exception 'Only the owner can confirm admin invites';
  end if;

  if invite.status = 'revoked' then
    raise exception 'Invite has been revoked';
  end if;

  if invite.expires_at is not null and invite.expires_at < now() then
    update public.team_invites
    set status = 'expired'
    where id = invite.id;
    raise exception 'Invite has expired';
  end if;

  if invite.status <> 'pending' then
    raise exception 'Invite cannot be confirmed';
  end if;

  if p_user_id is null then
    raise exception 'User is required';
  end if;

  if invite.claimed_by is null then
    raise exception 'Invite has not been claimed';
  end if;

  if invite.claimed_by <> p_user_id then
    raise exception 'User has not claimed this invite';
  end if;

  if not exists (
    select 1 from public.profiles as pr where pr.id = p_user_id
  ) then
    raise exception 'User profile not found';
  end if;

  if exists (
    select 1
    from public.teams as t
    where t.id = invite.team_id
      and t.owner_id = p_user_id
  ) then
    raise exception 'Owner is already on this team';
  end if;

  if exists (
    select 1
    from public.team_members as m
    where m.team_id = invite.team_id
      and m.user_id = p_user_id
  ) then
    raise exception 'Already a member of this team';
  end if;

  insert into public.team_members (team_id, user_id, role)
  values (invite.team_id, p_user_id, invite.role)
  returning * into member;

  update public.team_invites
  set
    status = 'accepted',
    accepted_by = p_user_id
  where id = invite.id;

  return member;
end;
$$;

create or replace function public.record_task_activity(
  p_task_id uuid,
  p_changes jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_source text := public.task_change_source();
  v_project_id uuid;
  v_row_id uuid;
begin
  if v_source is null
     or p_changes is null
     or jsonb_typeof(p_changes) <> 'array'
     or jsonb_array_length(p_changes) = 0 then
    return;
  end if;

  select t.project_id into v_project_id
  from public.tasks as t
  where t.id = p_task_id;

  if v_project_id is null
     -- NULL, not false, for a user outside the Team.
     or (v_actor is not null and public.can_edit_tasks(v_project_id) is not true) then
    return;
  end if;

  select a.id
    into v_row_id
  from public.activity_log as a
  where a.task_id = p_task_id
    and a.created_at = statement_timestamp()
    and a.action = 'task_updated'
    and a.user_id is not distinct from v_actor
  order by a.id
  limit 1;

  if v_row_id is not null then
    update public.activity_log as a
    set metadata = jsonb_set(
      a.metadata,
      '{changes}',
      coalesce(a.metadata -> 'changes', '[]'::jsonb) || p_changes
    )
    where a.id = v_row_id;
    return;
  end if;

  insert into public.activity_log (task_id, project_id, user_id, action, metadata, created_at)
  values (
    p_task_id,
    v_project_id,
    v_actor,
    'task_updated',
    jsonb_build_object('changes', p_changes)
      || case
        when v_source = 'github_webhook'
          then jsonb_build_object('source', 'github_webhook')
        else '{}'::jsonb
      end,
    statement_timestamp()
  );
end;
$$;
