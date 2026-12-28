import type {
    InviteTtlValue,
    ProjectMemberRole,
} from "@/features/teams/model/access";
import type { Tables } from "@/shared/api/database";

import { expiresAtFromTtl, MEMBER_ROLES } from "@/features/teams/model/access";
import { supabase } from "@/shared/api/supabase";

/** An invite as `get_team_invite_by_token` shows it on the invite page. */
export type InvitePreview = {
    claimed_by_me: boolean;
    email_matches: boolean;
    expires_at: null | string;
    id: string;
    is_claimed: boolean;
    kind: TeamInviteKind;
    role: ProjectMemberRole;
    status: TeamInviteStatus;
    team_id: string;
    team_name: string;
};

export type TeamInviteKind = "email" | "open";

export type TeamInviteRow = {
    accepted_by: null | string;
    claimed_by: null | string;
    claimed_profile: null | ProfileSnippet;
    created_at: string;
    email: null | string;
    expires_at: null | string;
    id: string;
    invited_by: string;
    kind: TeamInviteKind;
    redeem_count: number;
    role: ProjectMemberRole;
    status: TeamInviteStatus;
    team_id: string;
    token: string;
    updated_at: string;
};

export type TeamMemberRow = {
    created_at: string;
    profile: null | ProfileSnippet;
    role: ProjectMemberRole;
    team_id: string;
    updated_at: string;
    user_id: string;
};

export type TeamRow = Pick<
    Tables<"teams">,
    "created_at" | "id" | "name" | "owner_id" | "updated_at"
>;

type DatabaseTeamInvite = Omit<TeamInviteRow, "kind" | "role" | "status"> &
    Pick<Tables<"team_invites">, "kind" | "role" | "status">;

type DatabaseTeamMember = Omit<TeamMemberRow, "role"> &
    Pick<Tables<"team_members">, "role">;

type ProfileSnippet = Pick<
    Tables<"profiles">,
    "avatar_url" | "first_name" | "id" | "last_name" | "username"
>;

type TeamInviteStatus = "accepted" | "expired" | "pending" | "revoked";

const MEMBER_SELECT = `
  team_id,
  user_id,
  role,
  created_at,
  updated_at,
  profile:profiles!team_members_user_id_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  )
`;

const INVITE_SELECT = `
  id,
  team_id,
  email,
  kind,
  redeem_count,
  role,
  token,
  status,
  expires_at,
  invited_by,
  accepted_by,
  claimed_by,
  created_at,
  updated_at,
  claimed_profile:profiles!team_invites_claimed_by_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  )
`;

export async function acceptInviteByToken(token: string) {
    return supabase.rpc("accept_team_invite", { p_token: token });
}

export async function claimInviteByToken(token: string) {
    return supabase.rpc("claim_team_invite", { p_token: token });
}

export async function confirmTeamInvite(inviteId: string, userId: string) {
    return supabase.rpc("confirm_team_invite", {
        p_invite_id: inviteId,
        p_user_id: userId,
    });
}

export async function createTeamInvite(input: {
    email?: string;
    invitedBy: string;
    kind?: TeamInviteKind;
    role: ProjectMemberRole;
    teamId: string;
    ttl: InviteTtlValue;
}) {
    const kind = input.kind ?? "email";
    const result = await supabase
        .from("team_invites")
        .insert({
            email:
                kind === "open"
                    ? null
                    : (input.email ?? "").trim().toLowerCase(),
            expires_at: expiresAtFromTtl(input.ttl),
            invited_by: input.invitedBy,
            kind,
            role: input.role,
            team_id: input.teamId,
        })
        .select(INVITE_SELECT)
        .single();

    return {
        ...result,
        data: result.data ? mapInvite(result.data) : null,
    };
}

export async function fetchMyTeamMembership(
    teamId: string,
    userId: string
): Promise<{
    data: null | { role: ProjectMemberRole };
    error: null | { message: string };
}> {
    const result = await supabase
        .from("team_members")
        .select("role")
        .eq("team_id", teamId)
        .eq("user_id", userId)
        .maybeSingle();

    if (result.error) {
        return { data: null, error: result.error };
    }

    if (!result.data) {
        return { data: null, error: null };
    }

    if (!isMemberRole(result.data.role)) {
        return {
            data: null,
            error: {
                message: `Unknown team member role: ${String(result.data.role)}`,
            },
        };
    }

    return { data: { role: result.data.role }, error: null };
}

export async function fetchTeam(teamId: string) {
    const result = await supabase
        .from("teams")
        .select("id, name, owner_id, created_at, updated_at")
        .eq("id", teamId)
        .single();

    return {
        ...result,
        data: result.data,
    };
}

export async function fetchTeamInvites(teamId: string) {
    const result = await supabase
        .from("team_invites")
        .select(INVITE_SELECT)
        .eq("team_id", teamId)
        .order("created_at", { ascending: false });

    return {
        ...result,
        data: result.data?.map((row) => mapInvite(row)),
    };
}

export async function fetchTeamMembers(teamId: string) {
    const result = await supabase
        .from("team_members")
        .select(MEMBER_SELECT)
        .eq("team_id", teamId)
        .order("created_at", { ascending: true });

    return {
        ...result,
        data: result.data?.map((row) => mapMember(row)),
    };
}

export async function getInviteByToken(token: string) {
    return supabase.rpc("get_team_invite_by_token", { p_token: token });
}

export function inviteUrl(token: string) {
    if (globalThis.window === undefined) return `/invite/${token}`;
    return `${globalThis.location.origin}/invite/${token}`;
}

export async function removeTeamMember(teamId: string, userId: string) {
    return supabase
        .from("team_members")
        .delete()
        .eq("team_id", teamId)
        .eq("user_id", userId);
}

export async function revokeTeamInvite(inviteId: string) {
    const result = await supabase
        .from("team_invites")
        .update({ status: "revoked" })
        .eq("id", inviteId)
        .select(INVITE_SELECT)
        .single();

    return {
        ...result,
        data: result.data ? mapInvite(result.data) : null,
    };
}

/** Best-effort outbound email for an email-kind pending invite (Edge Function). */
export async function sendTeamInviteEmail(
    inviteId: string,
    captchaToken?: null | string
) {
    // Invite link origin comes only from Edge secret INVITE_APP_ORIGIN — never
    // from the SPA (caller-controlled origins enable phishing token links).
    return supabase.functions.invoke("send-team-invite", {
        body: { inviteId, ...(captchaToken ? { captchaToken } : {}) },
    });
}

export async function transferTeamOwnership(
    teamId: string,
    newOwnerId: string
) {
    return supabase.rpc("transfer_team_ownership", {
        p_new_owner_id: newOwnerId,
        p_team_id: teamId,
    });
}

export async function updateTeamMemberRole(
    teamId: string,
    userId: string,
    role: ProjectMemberRole
) {
    const result = await supabase
        .from("team_members")
        .update({ role })
        .eq("team_id", teamId)
        .eq("user_id", userId)
        .select(MEMBER_SELECT)
        .single();

    return {
        ...result,
        data: result.data ? mapMember(result.data) : null,
    };
}

function isMemberRole(value: unknown): value is ProjectMemberRole {
    return (MEMBER_ROLES as readonly string[]).includes(String(value));
}

function mapInvite(row: DatabaseTeamInvite): TeamInviteRow {
    return {
        ...row,
        kind: row.kind === "open" ? "open" : "email",
        role: row.role as ProjectMemberRole,
        status: row.status as TeamInviteStatus,
    };
}

function mapMember(row: DatabaseTeamMember): TeamMemberRow {
    return { ...row, role: row.role as ProjectMemberRole };
}
