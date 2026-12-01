-- BUG-167 (SEC-3): Team membership and ownership can no longer be forced on a
-- user without their consent.
--
--   * A user joins a Team only through the invite RPCs (accept_team_invite,
--     confirm_team_invite), which act on the invitee's own session. The legacy
--     team_members_insert policy let an Owner or Admin insert a row for any
--     user_id: it exposed the victim's profile through
--     profiles_select_own_or_shared and could fill their joined-Team cap.
--     The SPA never used it.
--
--   * teams.owner_id moves only through transfer_team_ownership, which
--     requires the new Owner to already be a Member (that is, to have
--     accepted an invite). A direct UPDATE let an Owner hand a Team to any
--     user and fill their owned-Team cap. Clients may now update only the
--     Team name; the RPC is security definer and is not subject to the
--     column grant.

drop policy if exists "team_members_insert" on public.team_members;
revoke insert on public.team_members from anon, authenticated;

revoke update on public.teams from anon, authenticated;
grant update (name) on public.teams to authenticated;
