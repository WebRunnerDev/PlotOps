import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronsUpDown, Plus, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { canCreateTeam, TEAMS_OWNED_CAP } from "@/entities/team";
import { useAuth } from "@/features/auth";
import { useTeams } from "@/features/teams";
import { CreateTeamDialog } from "@/features/teams/ui";
import { cn } from "@/shared/lib/utils";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";

type TeamSwitcherProperties = {
    className?: string;
    teamId: string;
};

/** Chevron next to the Team crumb: switch between the user's Teams. */
export function TeamSwitcher({ className, teamId }: TeamSwitcherProperties) {
    const { t } = useTranslation(["common", "home"]);
    const navigate = useNavigate();
    const { user } = useAuth();
    const { data: teams = [] } = useTeams();
    const [isCreateOpen, setIsCreateOpen] = useState(false);

    // Same cap as the Teams page: no user (Guest Mode) is never capped there.
    const isTeamCapReached = user ? !canCreateTeam(teams, user.id) : false;

    const goToTeam = (nextTeamId: string) => {
        void navigate({ params: { teamId: nextTeamId }, to: "/teams/$teamId" });
    };

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger
                    aria-label={t("teamSwitcher.label")}
                    className={cn(
                        "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-none border-0 bg-transparent text-muted-foreground outline-none transition-colors duration-200 ease-[var(--ease-out-quart)] hover:bg-primary/10 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-primary/10 data-popup-open:text-foreground",
                        className
                    )}
                >
                    <ChevronsUpDown aria-hidden className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                    {teams.map((team) => (
                        <DropdownMenuItem
                            className="cursor-pointer"
                            key={team.id}
                            onClick={() => goToTeam(team.id)}
                        >
                            <Check
                                className={cn(
                                    "size-3.5",
                                    team.id === teamId
                                        ? "opacity-100"
                                        : "opacity-0"
                                )}
                            />
                            <span className="truncate">{team.name}</span>
                        </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        className="cursor-pointer"
                        disabled={isTeamCapReached}
                        onClick={() => setIsCreateOpen(true)}
                    >
                        <Plus className="size-3.5" />
                        {t("home:createTeam")}
                    </DropdownMenuItem>
                    {isTeamCapReached ? (
                        <p className="px-1.5 pb-1 text-xs text-muted-foreground">
                            {t("home:createTeamCapReached", {
                                cap: TEAMS_OWNED_CAP,
                            })}
                        </p>
                    ) : null}
                    <DropdownMenuItem
                        className="cursor-pointer"
                        onClick={() => void navigate({ to: "/home" })}
                    >
                        <Users className="size-3.5" />
                        {t("teamSwitcher.allTeams")}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            <CreateTeamDialog
                onCreated={goToTeam}
                onOpenChange={setIsCreateOpen}
                open={isCreateOpen}
            />
        </>
    );
}
