import { Copy, Link2, Mail, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import {
    formatProfileDisplayName,
    guestActionPolicy,
    useAuth,
} from "@/features/auth";
import { useTurnstileToken } from "@/features/auth/ui";
import { isGuest } from "@/features/guest-mode";
import { inviteUrl } from "@/features/teams/api/team-members-api";
import {
    INVITE_TTL_OPTIONS,
    type InviteTtlValue,
    MEMBER_ROLES,
    type ProjectMemberRole,
} from "@/features/teams/model/access";
import {
    actorFromAccess,
    canConfirmClaimedInvite,
    canEditExistingMemberRole,
    canInviteWithRole,
    canLeaveTeam,
    canRemoveMember,
    canTransferOwnership,
} from "@/features/teams/model/member-actions";
import { useTeamAccess } from "@/features/teams/model/use-team-access";
import {
    useConfirmTeamInvite,
    useCreateTeamInvite,
    useRemoveTeamMember,
    useRevokeTeamInvite,
    useTeam,
    useTeamInvites,
    useTeamMembers,
    useTeamOwnerProfile,
    useTransferTeamOwnership,
    useUpdateTeamMemberRole,
} from "@/features/teams/model/use-team-members";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";
import { Badge } from "@/shared/shadcn/ui/badge";
import { Button } from "@/shared/shadcn/ui/button";
import { ButtonGroup } from "@/shared/shadcn/ui/button-group";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/shared/shadcn/ui/select";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

type InviteMode = "email" | "open";

/** An irreversible member action waiting for the user to confirm it. */
type MemberAction = {
    kind: MemberActionKind;
    name: string;
    userId: string;
};

type MemberActionKind = "leave" | "remove" | "transfer";

const MEMBER_ACTION_COPY: Record<
    MemberActionKind,
    {
        confirm: string;
        description: string;
        failed: string;
        succeeded: string;
        title: string;
    }
> = {
    leave: {
        confirm: "members.confirmLeave",
        description: "members.confirmLeaveDescription",
        failed: "members.leaveFailed",
        succeeded: "members.left",
        title: "members.confirmLeaveTitle",
    },
    remove: {
        confirm: "members.confirmRemove",
        description: "members.confirmRemoveDescription",
        failed: "members.removeFailed",
        succeeded: "members.removed",
        title: "members.confirmRemoveTitle",
    },
    transfer: {
        confirm: "members.confirmTransfer",
        description: "members.confirmTransferDescription",
        failed: "members.transferFailed",
        succeeded: "members.ownershipTransferred",
        title: "members.confirmTransferTitle",
    },
};

type TeamMembersSettingsProperties = {
    /** Refresh caches outside `teams` after a membership change (Projects). */
    onMembershipChanged?: () => void;
    teamId: string;
};

const AVATAR_TONES = [
    "bg-teal-600 text-white",
    "bg-violet-600 text-white",
    "bg-emerald-600 text-white",
    "bg-sky-600 text-white",
    "bg-rose-600 text-white",
    "bg-amber-600 text-black",
] as const;

export function TeamMembersSettings({
    onMembershipChanged,
    teamId,
}: TeamMembersSettingsProperties) {
    const { t } = useTranslation("board");
    const { user } = useAuth();
    const access = useTeamAccess(teamId);
    const actor = actorFromAccess(access);
    const guest = isGuest();
    const canCreateInvite = guestActionPolicy(guest).canCreateInvite;
    const { data: team } = useTeam(teamId);
    const { data: members, isLoading: membersLoading } = useTeamMembers(teamId);
    const { data: ownerProfile } = useTeamOwnerProfile(team?.owner_id);
    const { data: invites, isLoading: invitesLoading } = useTeamInvites(
        teamId,
        access.canManageMembers && !guest
    );

    const inviteCaptcha = useTurnstileToken("invite");
    const createInvite = useCreateTeamInvite(teamId, {
        getCaptchaToken: inviteCaptcha.getToken,
    });
    const revokeInvite = useRevokeTeamInvite(teamId);
    const confirmInvite = useConfirmTeamInvite(teamId, { onMembershipChanged });
    const updateRole = useUpdateTeamMemberRole(teamId);
    const removeMember = useRemoveTeamMember(teamId, { onMembershipChanged });
    const transferOwnership = useTransferTeamOwnership(teamId, {
        onMembershipChanged,
    });

    const [inviteMode, setInviteMode] = useState<InviteMode>("email");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState<ProjectMemberRole>("contributor");
    const [ttl, setTtl] = useState<InviteTtlValue>("7");
    const [lastInviteToken, setLastInviteToken] = useState<null | string>(null);
    const [searchQuery, setSearchQuery] = useState("");
    // Kept after close so the dialog's text doesn't blank during its exit animation.
    const [memberAction, setMemberAction] = useState<MemberAction>();
    const [memberActionOpen, setMemberActionOpen] = useState(false);
    const memberActionPending =
        removeMember.isPending || transferOwnership.isPending;

    const invitableRoles = useMemo(() => {
        if (!actor) return [] as ProjectMemberRole[];
        return MEMBER_ROLES.filter((item) => canInviteWithRole(actor, item));
    }, [actor]);

    const query = searchQuery.trim().toLowerCase();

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

    const showOwner =
        Boolean(team && ownerProfile) &&
        (!query ||
            [
                ownerProfile?.username,
                ownerProfile?.first_name,
                ownerProfile?.last_name,
                formatProfileDisplayName(ownerProfile ?? {}),
            ]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query)));

    const filteredMembers = useMemo(() => {
        const list = members ?? [];
        if (!query) return list;
        return list.filter((member) => {
            const profile = member.profile;
            if (!profile) return false;
            return [
                profile.username,
                profile.first_name,
                profile.last_name,
                formatProfileDisplayName(profile),
            ]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query));
        });
    }, [members, query]);

    const peopleCount = (team && ownerProfile ? 1 : 0) + (members?.length ?? 0);
    const visiblePeopleCount = (showOwner ? 1 : 0) + filteredMembers.length;

    if (access.isLoading) {
        return null;
    }

    if (access.isError) {
        return null;
    }

    if (!access.canManageMembers && !access.canView) {
        return null;
    }

    const copyInviteLink = async (
        token: string,
        options?: { silent?: boolean }
    ) => {
        try {
            await navigator.clipboard.writeText(inviteUrl(token));
            if (!options?.silent) {
                toast.success(t("members.linkCopied"));
            }
            return true;
        } catch {
            if (!options?.silent) {
                toast.error(t("members.copyFailed"));
            }
            return false;
        }
    };

    const onCreateInvite = async () => {
        if (!canCreateInvite) return;
        if (inviteMode === "email" && !email.trim()) return;
        try {
            const invite =
                inviteMode === "email"
                    ? await createInvite.mutateAsync({
                          email: email.trim(),
                          kind: "email",
                          role,
                          ttl,
                      })
                    : await createInvite.mutateAsync({
                          kind: "open",
                          role,
                          ttl,
                      });

            if (!invite) throw new Error("Invite create returned empty");

            if (inviteMode === "email") setEmail("");
            setLastInviteToken(invite.token);
            const copied = await copyInviteLink(invite.token, {
                silent: true,
            });
            toast.success(
                inviteMode === "email"
                    ? t("members.inviteCreated")
                    : t("members.openInviteCreated")
            );
            if (!copied) toast.error(t("members.copyFailed"));
        } catch {
            toast.error(t("members.inviteFailed"));
        }
    };

    const runMemberAction = async (action: MemberAction) => {
        const copy = MEMBER_ACTION_COPY[action.kind];
        try {
            await (action.kind === "transfer"
                ? transferOwnership.mutateAsync(action.userId)
                : removeMember.mutateAsync(action.userId));
            setMemberActionOpen(false);
            toast.success(t(copy.succeeded));
        } catch {
            toast.error(t(copy.failed));
        }
    };

    const askMemberAction = (action: MemberAction) => {
        setMemberAction(action);
        setMemberActionOpen(true);
    };

    const memberActionCopy = memberAction
        ? MEMBER_ACTION_COPY[memberAction.kind]
        : undefined;

    const setMode = (mode: InviteMode) => {
        setInviteMode(mode);
        setLastInviteToken(null);
    };

    return (
        <section
            aria-labelledby="team-settings-members-heading"
            className="flex flex-col gap-6 border-t border-border pt-8 sm:gap-7 sm:pt-10"
        >
            <div className="flex min-w-0 flex-col gap-2">
                <h2 className="text-h2" id="team-settings-members-heading">
                    {t("members.title")}
                </h2>
                <div aria-hidden className="h-px w-12 bg-primary/60" />
                <p className="max-w-prose text-ui text-muted-foreground">
                    {t("members.description")}
                </p>
                {guest ? (
                    <p className="text-ui text-muted-foreground">
                        {t("members.guestDemoNotice")}
                    </p>
                ) : undefined}
            </div>

            <div className="relative max-w-sm">
                <Search
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                    className="bg-card/70 pl-8 ring-1 ring-foreground/5"
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={t("members.searchPlaceholder")}
                    value={searchQuery}
                />
            </div>

            <div className="flex flex-col gap-3">
                <h3 className="font-mono text-meta tracking-[0.12em] text-muted-foreground uppercase">
                    {query
                        ? t("members.peopleFilteredCount", {
                              count: visiblePeopleCount,
                              total: peopleCount,
                          })
                        : t("members.peopleCount", { count: peopleCount })}
                </h3>
                {membersLoading ? (
                    <Spinner className="size-5 text-primary" />
                ) : visiblePeopleCount === 0 ? (
                    <p className="text-ui text-muted-foreground">
                        {t("members.noSearchMatches")}
                    </p>
                ) : (
                    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border/80 bg-card/70 ring-1 ring-foreground/5">
                        {showOwner && team && ownerProfile ? (
                            <li className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 transition-colors duration-300 [transition-timing-function:var(--ease-out-expo)] hover:bg-muted/35">
                                <Avatar className="size-8 rounded-md ring-1 ring-foreground/10">
                                    {ownerProfile.avatar_url ? (
                                        <AvatarImage
                                            alt=""
                                            src={ownerProfile.avatar_url}
                                        />
                                    ) : undefined}
                                    <AvatarFallback
                                        className={cn(
                                            "rounded-md text-meta",
                                            avatarTone(
                                                formatProfileDisplayName(
                                                    ownerProfile
                                                ) || "OW"
                                            )
                                        )}
                                    >
                                        {initials(
                                            formatProfileDisplayName(
                                                ownerProfile
                                            ) || "OW"
                                        )}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-ui">
                                        {formatProfileDisplayName(
                                            ownerProfile
                                        ) || t("members.unknownUser")}
                                        {user?.id === team.owner_id || guest
                                            ? ` (${t("members.you")})`
                                            : ""}
                                    </p>
                                </div>
                                <RoleBadge role="owner" />
                            </li>
                        ) : undefined}
                        {filteredMembers.map((member) => {
                            const name =
                                (member.profile
                                    ? formatProfileDisplayName(member.profile)
                                    : "") || t("members.unknownUser");
                            const canEditRole =
                                Boolean(actor) &&
                                member.user_id !== user?.id &&
                                canEditExistingMemberRole(actor!, member.role);
                            const canRemove =
                                Boolean(actor) &&
                                member.user_id !== user?.id &&
                                canRemoveMember(actor!, member.role);
                            const canLeave =
                                member.user_id === user?.id &&
                                Boolean(actor) &&
                                canLeaveTeam(actor!);
                            const canMakeOwner =
                                Boolean(actor) &&
                                canTransferOwnership(actor!) &&
                                member.user_id !== user?.id;

                            return (
                                <li
                                    className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 transition-colors duration-300 [transition-timing-function:var(--ease-out-expo)] hover:bg-muted/35"
                                    key={member.user_id}
                                >
                                    <Avatar className="size-8 rounded-md ring-1 ring-foreground/10">
                                        {member.profile?.avatar_url ? (
                                            <AvatarImage
                                                alt=""
                                                src={member.profile.avatar_url}
                                            />
                                        ) : undefined}
                                        <AvatarFallback
                                            className={cn(
                                                "rounded-md text-meta",
                                                avatarTone(name)
                                            )}
                                        >
                                            {initials(name)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-ui">
                                            {name}
                                            {member.user_id === user?.id
                                                ? ` (${t("members.you")})`
                                                : ""}
                                        </p>
                                    </div>
                                    <RoleBadge role={member.role} />
                                    {canEditRole ? (
                                        <Select
                                            onValueChange={(value) => {
                                                if (!value) return;
                                                void updateRole
                                                    .mutateAsync({
                                                        role: value as ProjectMemberRole,
                                                        userId: member.user_id,
                                                    })
                                                    .then(() =>
                                                        toast.success(
                                                            t(
                                                                "members.roleUpdated"
                                                            )
                                                        )
                                                    )
                                                    .catch(() =>
                                                        toast.error(
                                                            t(
                                                                "members.roleUpdateFailed"
                                                            )
                                                        )
                                                    );
                                            }}
                                            value={member.role}
                                        >
                                            <SelectTrigger className="h-8 w-36">
                                                <SelectValue>
                                                    {(value) =>
                                                        typeof value ===
                                                        "string"
                                                            ? roleLabel(
                                                                  value,
                                                                  t
                                                              )
                                                            : null
                                                    }
                                                </SelectValue>
                                            </SelectTrigger>
                                            <SelectContent>
                                                {invitableRoles.map((item) => (
                                                    <SelectItem
                                                        key={item}
                                                        value={item}
                                                    >
                                                        {roleLabel(item, t)}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    ) : undefined}
                                    {canRemove ? (
                                        <Button
                                            className="text-muted-foreground hover:text-destructive"
                                            disabled={memberActionPending}
                                            onClick={() => {
                                                askMemberAction({
                                                    kind: "remove",
                                                    name,
                                                    userId: member.user_id,
                                                });
                                            }}
                                            type="button"
                                            variant="outline"
                                        >
                                            {t("members.remove")}
                                        </Button>
                                    ) : undefined}
                                    {canMakeOwner ? (
                                        <Button
                                            disabled={memberActionPending}
                                            onClick={() => {
                                                askMemberAction({
                                                    kind: "transfer",
                                                    name,
                                                    userId: member.user_id,
                                                });
                                            }}
                                            type="button"
                                            variant="outline"
                                        >
                                            {t("members.makeOwner")}
                                        </Button>
                                    ) : undefined}
                                    {canLeave ? (
                                        <Button
                                            disabled={memberActionPending}
                                            onClick={() => {
                                                askMemberAction({
                                                    kind: "leave",
                                                    name,
                                                    userId: member.user_id,
                                                });
                                            }}
                                            type="button"
                                            variant="outline"
                                        >
                                            {t("members.leave")}
                                        </Button>
                                    ) : undefined}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            {access.canManageMembers ? (
                <>
                    {guest ? undefined : (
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
                                <Spinner className="size-5 text-primary" />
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
                                                        ? t(
                                                              "members.openInviteLabel"
                                                          )
                                                        : (invite.email ?? "")}
                                                </p>
                                                <p className="text-meta text-muted-foreground">
                                                    {roleLabel(invite.role, t)}
                                                    {" · "}
                                                    {formatExpiresAt(
                                                        invite.expires_at,
                                                        t
                                                    )}
                                                    {invite.kind === "open" ? (
                                                        <span>
                                                            {" · "}
                                                            {t(
                                                                "members.openRedeemCount",
                                                                {
                                                                    count: invite.redeem_count,
                                                                }
                                                            )}
                                                        </span>
                                                    ) : undefined}
                                                    {invite.claimed_profile ? (
                                                        <span className="text-amber-500">
                                                            {" · "}
                                                            {t(
                                                                "members.claimedBy",
                                                                {
                                                                    name:
                                                                        (invite.claimed_profile
                                                                            ? formatProfileDisplayName(
                                                                                  invite.claimed_profile
                                                                              )
                                                                            : "") ||
                                                                        t(
                                                                            "members.unknownUser"
                                                                        ),
                                                                }
                                                            )}
                                                        </span>
                                                    ) : undefined}
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    onClick={() =>
                                                        void copyInviteLink(
                                                            invite.token
                                                        )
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
                                                canConfirmClaimedInvite(
                                                    actor,
                                                    invite.role
                                                ) ? (
                                                    <Button
                                                        disabled={
                                                            confirmInvite.isPending
                                                        }
                                                        onClick={() => {
                                                            void confirmInvite
                                                                .mutateAsync({
                                                                    inviteId:
                                                                        invite.id,
                                                                    userId: invite.claimed_by!,
                                                                })
                                                                .then(() =>
                                                                    toast.success(
                                                                        t(
                                                                            "members.confirmed"
                                                                        )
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
                                                    disabled={
                                                        revokeInvite.isPending
                                                    }
                                                    onClick={() => {
                                                        void revokeInvite
                                                            .mutateAsync(
                                                                invite.id
                                                            )
                                                            .then(() =>
                                                                toast.success(
                                                                    t(
                                                                        "members.revoked"
                                                                    )
                                                                )
                                                            )
                                                            .catch(() =>
                                                                toast.error(
                                                                    t(
                                                                        "members.revokeFailed"
                                                                    )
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
                    )}

                    {canCreateInvite ? (
                        <div className="flex flex-col gap-4 rounded-xl border border-border/80 border-l-2 border-l-primary/70 bg-card/70 p-4 ring-1 ring-foreground/5 sm:p-5">
                            <div className="flex min-w-0 flex-col gap-2">
                                <div className="flex items-center gap-2">
                                    <UserPlus className="size-4 shrink-0 text-primary" />
                                    <h3 className="text-h3">
                                        {t("members.inviteTitle")}
                                    </h3>
                                </div>
                                <ButtonGroup
                                    aria-label={t("members.inviteTitle")}
                                    className="w-full sm:w-fit"
                                >
                                    <Button
                                        aria-pressed={inviteMode === "email"}
                                        className="min-w-0 flex-1 sm:flex-none"
                                        onClick={() => setMode("email")}
                                        type="button"
                                        variant={
                                            inviteMode === "email"
                                                ? "default"
                                                : "outline"
                                        }
                                    >
                                        <Mail data-icon="inline-start" />
                                        {t("members.inviteModeEmail")}
                                    </Button>
                                    <Button
                                        aria-pressed={inviteMode === "open"}
                                        className="min-w-0 flex-1 sm:flex-none"
                                        onClick={() => setMode("open")}
                                        type="button"
                                        variant={
                                            inviteMode === "open"
                                                ? "default"
                                                : "outline"
                                        }
                                    >
                                        <Link2 data-icon="inline-start" />
                                        {t("members.inviteModeOpen")}
                                    </Button>
                                </ButtonGroup>
                                <p className="max-w-prose text-ui text-muted-foreground">
                                    {inviteMode === "email"
                                        ? t("members.inviteHintEmail")
                                        : t("members.inviteHintOpen")}
                                </p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {inviteMode === "email" ? (
                                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                                        <Label htmlFor="invite-email">
                                            {t("members.email")}
                                        </Label>
                                        <Input
                                            autoComplete="email"
                                            id="invite-email"
                                            onChange={(event) =>
                                                setEmail(event.target.value)
                                            }
                                            placeholder={t(
                                                "members.emailPlaceholder"
                                            )}
                                            type="email"
                                            value={email}
                                        />
                                    </div>
                                ) : undefined}
                                <div className="flex flex-col gap-1.5">
                                    <Label>{t("members.role")}</Label>
                                    <Select
                                        onValueChange={(value) => {
                                            if (value)
                                                setRole(
                                                    value as ProjectMemberRole
                                                );
                                        }}
                                        value={role}
                                    >
                                        <SelectTrigger className="w-full">
                                            <SelectValue>
                                                {(value) =>
                                                    typeof value === "string"
                                                        ? roleLabel(value, t)
                                                        : null
                                                }
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            {invitableRoles.map((item) => (
                                                <SelectItem
                                                    key={item}
                                                    value={item}
                                                >
                                                    {roleLabel(item, t)}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label>{t("members.ttl")}</Label>
                                    <Select
                                        onValueChange={(value) => {
                                            if (value)
                                                setTtl(value as InviteTtlValue);
                                        }}
                                        value={ttl}
                                    >
                                        <SelectTrigger className="w-full">
                                            <SelectValue>
                                                {(value) =>
                                                    typeof value === "string"
                                                        ? t(
                                                              `members.ttlOptions.${value}`
                                                          )
                                                        : null
                                                }
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            {INVITE_TTL_OPTIONS.map((item) => (
                                                <SelectItem
                                                    key={item.value}
                                                    value={item.value}
                                                >
                                                    {t(
                                                        `members.ttlOptions.${item.value}`
                                                    )}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="flex flex-col gap-3">
                                {inviteMode === "email"
                                    ? inviteCaptcha.widget
                                    : null}
                                <Button
                                    className="w-full sm:w-fit"
                                    disabled={
                                        createInvite.isPending ||
                                        (inviteMode === "email" &&
                                            !email.trim())
                                    }
                                    onClick={() => void onCreateInvite()}
                                    type="button"
                                >
                                    {createInvite.isPending ? (
                                        <Spinner className="size-4" />
                                    ) : inviteMode === "email" ? (
                                        <Mail data-icon="inline-start" />
                                    ) : (
                                        <Link2 data-icon="inline-start" />
                                    )}
                                    {inviteMode === "email"
                                        ? t("members.createInvite")
                                        : t("members.createOpenInvite")}
                                </Button>
                                {lastInviteToken ? (
                                    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-border/70 bg-background/60 p-3">
                                        <Label htmlFor="last-invite-url">
                                            {t("members.lastInviteLabel")}
                                        </Label>
                                        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                                            <Input
                                                className="min-w-0 font-mono text-meta"
                                                id="last-invite-url"
                                                readOnly
                                                value={inviteUrl(
                                                    lastInviteToken
                                                )}
                                            />
                                            <Button
                                                className="shrink-0"
                                                onClick={() =>
                                                    void copyInviteLink(
                                                        lastInviteToken
                                                    )
                                                }
                                                type="button"
                                                variant="outline"
                                            >
                                                <Copy data-icon="inline-start" />
                                                {t("members.copyLink")}
                                            </Button>
                                        </div>
                                    </div>
                                ) : undefined}
                            </div>
                        </div>
                    ) : guest ? (
                        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border/80 bg-card/50 p-4 sm:p-5">
                            <div className="flex items-center gap-2">
                                <UserPlus className="size-4 shrink-0 text-muted-foreground" />
                                <h3 className="text-h3">
                                    {t("members.inviteTitle")}
                                </h3>
                            </div>
                            <p className="text-ui text-muted-foreground">
                                {t("members.guestInviteUnavailable")}
                            </p>
                        </div>
                    ) : undefined}
                </>
            ) : undefined}

            {memberAction && memberActionCopy ? (
                <ConfirmDialog
                    cancelLabel={t("members.confirmCancel")}
                    confirmLabel={t(memberActionCopy.confirm)}
                    description={t(memberActionCopy.description, {
                        name: memberAction.name,
                    })}
                    onCancel={() => setMemberActionOpen(false)}
                    onConfirm={() => {
                        void runMemberAction(memberAction);
                    }}
                    open={memberActionOpen}
                    pending={memberActionPending}
                    title={t(memberActionCopy.title, {
                        name: memberAction.name,
                    })}
                />
            ) : undefined}
        </section>
    );
}

function avatarTone(seed: string) {
    let hash = 0;
    for (const char of seed) {
        hash = (hash + char.codePointAt(0)!) % AVATAR_TONES.length;
    }
    return AVATAR_TONES[hash] ?? AVATAR_TONES[0];
}

function formatExpiresAt(
    expiresAt: null | string,
    t: (key: string, options?: Record<string, unknown>) => string
) {
    if (!expiresAt) return t("members.expiresNever");
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (Number.isNaN(ms) || ms <= 0) return t("members.expiresSoon");
    const days = Math.ceil(ms / (1000 * 60 * 60 * 24));
    if (days <= 1) return t("members.expiresInDays", { count: 1 });
    return t("members.expiresInDays", { count: days });
}

function initials(name: string) {
    return name.slice(0, 2).toUpperCase();
}

function RoleBadge({ role }: { role: string }) {
    const { t } = useTranslation("board");
    return (
        <Badge className={roleBadgeClass(role)} variant="outline">
            {roleLabel(role, t)}
        </Badge>
    );
}

/** Outline badges as in Figma — uppercase Role name, colored border + text. */
function roleBadgeClass(role: string) {
    switch (role) {
        case "admin": {
            return "border-fuchsia-500/70 bg-transparent font-mono text-xs tracking-wide text-fuchsia-400 uppercase";
        }
        case "contributor": {
            return "border-sky-500/70 bg-transparent font-mono text-xs tracking-wide text-sky-400 uppercase";
        }
        case "manager": {
            return "border-orange-500/70 bg-transparent font-mono text-xs tracking-wide text-orange-400 uppercase";
        }
        case "owner": {
            return "border-amber-500/70 bg-transparent font-mono text-xs tracking-wide text-amber-400 uppercase";
        }
        default: {
            return "border-border bg-transparent font-mono text-xs tracking-wide text-muted-foreground uppercase";
        }
    }
}

function roleLabel(role: string, t: (key: string) => string) {
    return t(`members.roles.${role}`);
}
