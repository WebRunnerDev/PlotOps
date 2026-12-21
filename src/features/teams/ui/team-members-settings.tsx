import { Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { guestActionPolicy } from "@/features/auth";
import { isGuest } from "@/features/guest-mode";
import { actorFromAccess } from "@/features/teams/model/member-actions";
import { useTeamAccess } from "@/features/teams/model/use-team-access";
import { TeamInviteForm } from "@/features/teams/ui/team-invite-form";
import { TeamMembersList } from "@/features/teams/ui/team-members-list";
import { TeamPendingInvites } from "@/features/teams/ui/team-pending-invites";
import { Input } from "@/shared/shadcn/ui/input";

type TeamMembersSettingsProperties = {
    /** Refresh caches outside `teams` after a membership change (Projects). */
    onMembershipChanged?: () => void;
    teamId: string;
};

/** Team Settings → Members: search over the people and the pending invites. */
export function TeamMembersSettings({
    onMembershipChanged,
    teamId,
}: TeamMembersSettingsProperties) {
    const { t } = useTranslation("board");
    const access = useTeamAccess(teamId);
    const actor = actorFromAccess(access);
    const guest = isGuest();
    const canCreateInvite = guestActionPolicy(guest).canCreateInvite;
    const [searchQuery, setSearchQuery] = useState("");
    const query = searchQuery.trim().toLowerCase();

    if (access.isLoading) {
        return null;
    }

    if (access.isError) {
        return null;
    }

    if (!access.canManageMembers && !access.canView) {
        return null;
    }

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
                    aria-label={t("members.searchLabel")}
                    className="bg-card/70 pl-8 ring-1 ring-foreground/5"
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={t("members.searchPlaceholder")}
                    value={searchQuery}
                />
            </div>

            <TeamMembersList
                actor={actor}
                onMembershipChanged={onMembershipChanged}
                query={query}
                teamId={teamId}
            />

            {access.canManageMembers ? (
                <>
                    {guest ? undefined : (
                        <TeamPendingInvites
                            actor={actor}
                            onMembershipChanged={onMembershipChanged}
                            query={query}
                            teamId={teamId}
                        />
                    )}

                    {canCreateInvite ? (
                        <TeamInviteForm actor={actor} teamId={teamId} />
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
        </section>
    );
}
