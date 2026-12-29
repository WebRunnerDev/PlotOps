import {
    skipToken,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { TurnstileTokenGetter } from "@/features/auth/ui";
import type {
    InviteTtlValue,
    ProjectMemberRole,
} from "@/features/teams/model/access";

import { useAuth } from "@/features/auth";
import { getGuestDisplayIdentity, isGuest } from "@/features/guest-mode";
import { resolveTeamsProvider } from "@/features/teams/api/resolve-teams-provider";
import {
    confirmTeamInvite,
    createTeamInvite,
    fetchTeamInvites,
    fetchTeamMembers,
    removeTeamMember,
    revokeTeamInvite,
    sendTeamInviteEmail,
    type TeamInviteKind,
    transferTeamOwnership,
    updateTeamMemberRole,
} from "@/features/teams/api/team-members-api";
import { teamKeys } from "@/features/teams/model/query-keys";
import { supabase } from "@/shared/api/supabase";

/**
 * Team membership changes also stale the Team's Projects (their `owner_id`
 * is the Team Owner) and the Project lists. The caller wires that refresh —
 * `teams` does not import `projects`. Project members need none: they are
 * read from `teamKeys.members`.
 */
export type TeamMembershipChangeOptions = {
    onMembershipChanged?: () => void;
};

export function useConfirmTeamInvite(
    teamId: string,
    options?: TeamMembershipChangeOptions
) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (input: { inviteId: string; userId: string }) => {
            const { data, error } = await confirmTeamInvite(
                input.inviteId,
                input.userId
            );
            if (error) throw error;
            return data;
        },
        onSuccess: (_data, input) => {
            void queryClient.invalidateQueries({
                queryKey: teamKeys.invites(teamId),
            });
            void queryClient.invalidateQueries({
                queryKey: teamKeys.members(teamId),
            });
            void queryClient.invalidateQueries({
                queryKey: teamKeys.myMembership(teamId, input.userId),
            });
            options?.onMembershipChanged?.();
        },
    });
}

export function useCreateTeamInvite(
    teamId: string,
    options?: {
        /** Turnstile token source for the email send (Edge `siteverify`). */
        getCaptchaToken?: TurnstileTokenGetter;
    }
) {
    const queryClient = useQueryClient();
    const { user } = useAuth();
    const { t } = useTranslation("board");

    return useMutation({
        mutationFn: async (input: {
            email?: string;
            kind?: TeamInviteKind;
            role: ProjectMemberRole;
            ttl: InviteTtlValue;
        }) => {
            if (!user?.id) throw new Error("Not authenticated");
            const kind = input.kind ?? "email";
            if (kind === "email" && !input.email?.trim()) {
                throw new Error("Email is required");
            }
            const { data, error } = await createTeamInvite({
                email: input.email,
                invitedBy: user.id,
                kind,
                role: input.role,
                teamId,
                ttl: input.ttl,
            });
            if (error) throw error;
            if (kind === "email" && data?.id) {
                const captchaToken =
                    (await options?.getCaptchaToken?.()) ?? null;
                const { data: sendData, error: sendError } =
                    await sendTeamInviteEmail(data.id, captchaToken);
                const sendFailed =
                    Boolean(sendError) ||
                    (sendData !== null &&
                        typeof sendData === "object" &&
                        "error" in sendData &&
                        Boolean((sendData as { error?: unknown }).error));
                const sendSkipped =
                    !sendFailed &&
                    sendData !== null &&
                    typeof sendData === "object" &&
                    (sendData as { skipped?: unknown }).skipped === true;
                if (sendFailed) {
                    toast.message(t("members.inviteEmailDelayed"));
                } else if (sendSkipped) {
                    // Email delivery is off (ADR 0038): the copied link is the invite.
                    toast.message(t("members.inviteEmailOff"));
                }
            }
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: teamKeys.invites(teamId),
            });
        },
    });
}

export function useRemoveTeamMember(
    teamId: string,
    options?: TeamMembershipChangeOptions
) {
    const queryClient = useQueryClient();
    const { user } = useAuth();

    return useMutation({
        mutationFn: async (userId: string) => {
            const { error } = await removeTeamMember(teamId, userId);
            if (error) throw error;
        },
        onSuccess: (_data, removedUserId) => {
            void queryClient.invalidateQueries({
                queryKey: teamKeys.members(teamId),
            });
            options?.onMembershipChanged?.();
            void queryClient.invalidateQueries({
                queryKey: teamKeys.myMembership(teamId, removedUserId),
            });
            if (user?.id) {
                void queryClient.invalidateQueries({
                    queryKey: teamKeys.myMembership(teamId, user.id),
                });
            }
        },
    });
}

export function useRevokeTeamInvite(teamId: string) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (inviteId: string) => {
            const { data, error } = await revokeTeamInvite(inviteId);
            if (error) throw error;
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: teamKeys.invites(teamId),
            });
        },
    });
}

export function useTeam(teamId: string) {
    const provider = resolveTeamsProvider(isGuest());

    return useQuery({
        enabled: Boolean(teamId),
        queryFn: async () => {
            const { data, error } = await provider.fetchTeam(teamId);
            if (error) throw error;
            return data;
        },
        queryKey: teamKeys.detail(teamId),
    });
}

export function useTeamInvites(teamId: string) {
    const guest = isGuest();

    return useQuery({
        enabled: Boolean(teamId) && !guest,
        queryFn: async () => {
            const { data, error } = await fetchTeamInvites(teamId);
            if (error) throw error;
            return data ?? [];
        },
        queryKey: teamKeys.invites(teamId),
    });
}

export function useTeamMembers(teamId: string) {
    const guest = isGuest();

    return useQuery({
        enabled: Boolean(teamId),
        queryFn: async () => {
            if (guest) {
                return [];
            }
            const { data, error } = await fetchTeamMembers(teamId);
            if (error) throw error;
            return data ?? [];
        },
        queryKey: teamKeys.members(teamId),
    });
}

export function useTeamOwnerProfile(ownerId: string | undefined) {
    const guest = isGuest();

    return useQuery({
        queryFn: ownerId
            ? async () => {
                  if (guest) {
                      const identity = getGuestDisplayIdentity();
                      if (!identity) {
                          throw new Error("No Guest Session");
                      }
                      return {
                          avatar_url: null as null | string,
                          first_name: identity.firstName,
                          id: ownerId,
                          last_name: identity.lastName,
                          username: identity.username,
                      };
                  }

                  const { data, error } = await supabase
                      .from("profiles")
                      .select("id, username, avatar_url, first_name, last_name")
                      .eq("id", ownerId)
                      .single();
                  if (error) throw error;
                  return data;
              }
            : skipToken,
        queryKey: teamKeys.ownerProfile(ownerId, guest),
    });
}

export function useTransferTeamOwnership(
    teamId: string,
    options?: TeamMembershipChangeOptions
) {
    const queryClient = useQueryClient();
    const { user } = useAuth();

    return useMutation({
        mutationFn: async (newOwnerId: string) => {
            const { data, error } = await transferTeamOwnership(
                teamId,
                newOwnerId
            );
            if (error) throw error;
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: teamKeys.detail(teamId),
            });
            void queryClient.invalidateQueries({
                queryKey: teamKeys.members(teamId),
            });
            options?.onMembershipChanged?.();
            if (user?.id) {
                void queryClient.invalidateQueries({
                    queryKey: teamKeys.myMembership(teamId, user.id),
                });
            }
        },
    });
}

export function useUpdateTeamMemberRole(teamId: string) {
    const queryClient = useQueryClient();
    const { user } = useAuth();

    return useMutation({
        mutationFn: async (input: {
            role: ProjectMemberRole;
            userId: string;
        }) => {
            const { data, error } = await updateTeamMemberRole(
                teamId,
                input.userId,
                input.role
            );
            if (error) throw error;
            return data;
        },
        onSuccess: (_data, input) => {
            void queryClient.invalidateQueries({
                queryKey: teamKeys.members(teamId),
            });
            void queryClient.invalidateQueries({
                queryKey: teamKeys.myMembership(teamId, input.userId),
            });
            if (user?.id) {
                void queryClient.invalidateQueries({
                    queryKey: teamKeys.myMembership(teamId, user.id),
                });
            }
        },
    });
}
