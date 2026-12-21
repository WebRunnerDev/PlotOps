import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { ProjectMemberRole } from "@/features/teams/model/access";
import type { MemberActionActor } from "@/features/teams/model/member-actions";

import { formatProfileDisplayName, useAuth } from "@/features/auth";
import { isGuest } from "@/features/guest-mode";
import { invitableRoles } from "@/features/teams/lib/invitable-roles";
import { avatarTone, initials } from "@/features/teams/lib/member-avatar";
import { roleLabel } from "@/features/teams/lib/role-label";
import {
    canEditExistingMemberRole,
    canLeaveTeam,
    canRemoveMember,
    canTransferOwnership,
} from "@/features/teams/model/member-actions";
import {
    useRemoveTeamMember,
    useTeam,
    useTeamMembers,
    useTeamOwnerProfile,
    useTransferTeamOwnership,
    useUpdateTeamMemberRole,
} from "@/features/teams/model/use-team-members";
import { RoleBadge } from "@/features/teams/ui/role-badge";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/shared/shadcn/ui/select";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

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

type TeamMembersListProperties = {
    /** What the viewer may do to other Team Members; null without a Role. */
    actor: MemberActionActor | null;
    onMembershipChanged?: () => void;
    /** Trimmed, lower-case search text; "" shows everyone. */
    query: string;
    teamId: string;
};

/** The Owner and Team Members, with Role changes, removal, transfer and leave. */
export function TeamMembersList({
    actor,
    onMembershipChanged,
    query,
    teamId,
}: TeamMembersListProperties) {
    const { t } = useTranslation("board");
    const { user } = useAuth();
    const guest = isGuest();
    const roles = invitableRoles(actor);
    const { data: team } = useTeam(teamId);
    const { data: members, isLoading: membersLoading } = useTeamMembers(teamId);
    const { data: ownerProfile } = useTeamOwnerProfile(team?.owner_id);
    const updateRole = useUpdateTeamMemberRole(teamId);
    const removeMember = useRemoveTeamMember(teamId, { onMembershipChanged });
    const transferOwnership = useTransferTeamOwnership(teamId, {
        onMembershipChanged,
    });
    // Kept after close so the dialog's text doesn't blank during its exit animation.
    const [memberAction, setMemberAction] = useState<MemberAction>();
    const [memberActionOpen, setMemberActionOpen] = useState(false);
    const memberActionPending =
        removeMember.isPending || transferOwnership.isPending;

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

    return (
        <>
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
                                            <SelectTrigger
                                                aria-label={t(
                                                    "members.roleOf",
                                                    { name }
                                                )}
                                                className="h-8 w-40"
                                            >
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
                                                {roles.map((item) => (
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
        </>
    );
}
