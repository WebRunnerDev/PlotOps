import { Copy } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { MemberActionActor } from "@/features/teams/model/member-actions";

import { formatProfileDisplayName } from "@/features/auth";
import { formatExpiresAt } from "@/features/teams/lib/format-invite-expiry";
import { roleLabel } from "@/features/teams/lib/role-label";
import { canConfirmClaimedInvite } from "@/features/teams/model/member-actions";
import { useCopyInviteLink } from "@/features/teams/model/use-copy-invite-link";
import {
    useConfirmTeamInvite,
    useRevokeTeamInvite,
    useTeamInvites,
} from "@/features/teams/model/use-team-members";
import { Button } from "@/shared/shadcn/ui/button";
import { SkeletonList } from "@/shared/ui/loading-skeletons";

type TeamPendingInvitesProperties = {
    actor: MemberActionActor | null;
    onMembershipChanged?: () => void;
    /** Trimmed, lower-case search text; "" shows every pending invite. */
    query: string;
    teamId: string;
};

/** Pending Team invites: copy the link, confirm a claimed one, revoke. */
export function TeamPendingInvites({
    actor,
    onMembershipChanged,
    query,
    teamId,
}: TeamPendingInvitesProperties) {
    const { t } = useTranslation("board");
    const { data: invites, isLoading: invitesLoading } = useTeamInvites(teamId);
    const revokeInvite = useRevokeTeamInvite(teamId);
    const confirmInvite = useConfirmTeamInvite(teamId, { onMembershipChanged });
    const copyInviteLink = useCopyInviteLink();

    const pendingInvites = useMemo(() => {
        const pending = (invites ?? []).filter(
            (invite) => invite.status === "pending"
        );
        if (!query) return pending;
        return pending.filter((invite) => {
            const email = invite.email?.toLowerCase() ?? "";
            const openLabel = t("members.openInviteLabel").toLowerCase();
            return (
                email.includes(query) ||
                (invite.kind === "open" && openLabel.includes(query)) ||
                invite.role.toLowerCase().includes(query) ||
                roleLabel(invite.role, t).toLowerCase().includes(query)
            );
        });
    }, [invites, query, t]);

    const pendingInvitesTotal = useMemo(
        () =>
            (invites ?? []).filter((invite) => invite.status === "pending")
                .length,
        [invites]
    );

    return (
        <div className="flex flex-col gap-3">
            <h3 className="font-mono text-meta tracking-[0.12em] text-muted-foreground uppercase">
                {query
                    ? t("members.pendingInvitesFilteredCount", {
                          count: pendingInvites.length,
                          total: pendingInvitesTotal,
                      })
                    : t("members.pendingInvitesCount", {
                          count: pendingInvitesTotal,
                      })}
            </h3>
            {invitesLoading ? (
                <SkeletonList frame="people" rows={2} secondLine />
            ) : pendingInvitesTotal === 0 ? (
                <p className="text-ui text-muted-foreground">
                    {t("members.noPending")}
                </p>
            ) : pendingInvites.length === 0 ? (
                <p className="text-ui text-muted-foreground">
                    {t("members.noSearchMatches")}
                </p>
            ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border/80 bg-card/70 ring-1 ring-foreground/5">
                    {pendingInvites.map((invite) => (
                        <li
                            className="flex flex-col gap-2 px-3.5 py-2.5 transition-colors duration-300 [transition-timing-function:var(--ease-out-expo)] hover:bg-muted/35 sm:flex-row sm:items-center"
                            key={invite.id}
                        >
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-ui">
                                    {invite.kind === "open"
                                        ? t("members.openInviteLabel")
                                        : (invite.email ?? "")}
                                </p>
                                <p className="text-meta text-muted-foreground">
                                    {roleLabel(invite.role, t)}
                                    {" · "}
                                    {formatExpiresAt(invite.expires_at, t)}
                                    {invite.kind === "open" ? (
                                        <span>
                                            {" · "}
                                            {t("members.openRedeemCount", {
                                                count: invite.redeem_count,
                                            })}
                                        </span>
                                    ) : undefined}
                                    {invite.claimed_profile ? (
                                        <span className="text-amber-500">
                                            {" · "}
                                            {t("members.claimedBy", {
                                                name:
                                                    (invite.claimed_profile
                                                        ? formatProfileDisplayName(
                                                              invite.claimed_profile
                                                          )
                                                        : "") ||
                                                    t("members.unknownUser"),
                                            })}
                                        </span>
                                    ) : undefined}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    onClick={() =>
                                        void copyInviteLink(invite.token)
                                    }
                                    type="button"
                                    variant="outline"
                                >
                                    <Copy data-icon="inline-start" />
                                    {t("members.copyLink")}
                                </Button>
                                {invite.claimed_by &&
                                invite.kind === "email" &&
                                actor &&
                                canConfirmClaimedInvite(actor, invite.role) ? (
                                    <Button
                                        disabled={confirmInvite.isPending}
                                        onClick={() => {
                                            void confirmInvite
                                                .mutateAsync({
                                                    inviteId: invite.id,
                                                    userId: invite.claimed_by!,
                                                })
                                                .then(() =>
                                                    toast.success(
                                                        t("members.confirmed")
                                                    )
                                                )
                                                .catch(() =>
                                                    toast.error(
                                                        t(
                                                            "members.confirmFailed"
                                                        )
                                                    )
                                                );
                                        }}
                                        size="sm"
                                        type="button"
                                    >
                                        {t("members.confirm")}
                                    </Button>
                                ) : undefined}
                                <Button
                                    className="text-muted-foreground hover:text-destructive"
                                    disabled={revokeInvite.isPending}
                                    onClick={() => {
                                        void revokeInvite
                                            .mutateAsync(invite.id)
                                            .then(() =>
                                                toast.success(
                                                    t("members.revoked")
                                                )
                                            )
                                            .catch(() =>
                                                toast.error(
                                                    t("members.revokeFailed")
                                                )
                                            );
                                    }}
                                    type="button"
                                    variant="ghost"
                                >
                                    {t("members.revoke")}
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
