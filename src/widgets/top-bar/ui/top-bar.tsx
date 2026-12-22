import { Link, useParams } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
    DEMO_ACCOUNT_BADGE_I18N_KEY,
    demoAccountBadgeVisible,
} from "@/features/auth";
import { CommandPaletteTrigger } from "@/features/command-palette/ui";
import { useIsGuest } from "@/features/guest-mode";
import { NotificationDrawer } from "@/features/notifications/ui";
import { useProject } from "@/features/projects";
import { useTeam } from "@/features/teams";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/shadcn/ui/badge";

import { ProjectSectionNav } from "./project-section-nav";
import { ProjectSwitcher } from "./project-switcher";
import { TeamSwitcher } from "./team-switcher";
import { UserMenu } from "./user-menu";

export function TopBar() {
    const { t } = useTranslation("common");
    const showDemoBadge = demoAccountBadgeVisible(useIsGuest());
    const parameters = useParams({ strict: false });
    const projectId =
        typeof parameters.projectId === "string"
            ? parameters.projectId
            : undefined;
    const boardId =
        typeof parameters.boardId === "string" ? parameters.boardId : undefined;
    const teamIdFromRoute =
        typeof parameters.teamId === "string" ? parameters.teamId : undefined;

    const { data: project } = useProject(projectId ?? "");
    const teamId = teamIdFromRoute ?? project?.team_id;
    const { data: team } = useTeam(teamId ?? "");

    const showBreadcrumb = Boolean(teamId || projectId);

    return (
        <header
            className={cn(
                "sticky top-0 z-40 shrink-0 border-b border-primary/25 bg-background/90 px-4 backdrop-blur-md",
                // Mobile: brand | actions, nav on second row.
                // sm+: three equal columns — center scrolls instead of overlapping sides.
                "grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] items-center gap-x-2 gap-y-1 py-1",
                "sm:h-12 sm:grid-cols-3 sm:grid-rows-1 sm:gap-3 sm:py-0",
                "[view-transition-name:top-bar]"
            )}
        >
            <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2">
                <Link
                    className="shrink-0 font-mono text-sm font-semibold tracking-tight text-foreground transition-colors duration-200 ease-[var(--ease-out-quart)] hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                    to="/home"
                >
                    PlotOps
                </Link>

                {showDemoBadge ? (
                    <Badge
                        className="shrink-0 font-mono tracking-wide uppercase"
                        title={t("guest.demoAccountHint")}
                        variant="outline"
                    >
                        {t(DEMO_ACCOUNT_BADGE_I18N_KEY)}
                    </Badge>
                ) : null}

                {showBreadcrumb ? (
                    <nav
                        aria-label={t("nav.breadcrumb")}
                        className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground"
                    >
                        <ChevronRight
                            aria-hidden
                            className="size-3.5 shrink-0 opacity-50 max-sm:hidden"
                        />
                        {teamId && team?.name ? (
                            <>
                                <Link
                                    className={cn(
                                        "hidden min-w-0 truncate transition-colors duration-200 ease-[var(--ease-out-quart)] hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 sm:inline",
                                        !projectId && "text-foreground"
                                    )}
                                    params={{ teamId }}
                                    to="/teams/$teamId"
                                >
                                    {team.name}
                                </Link>
                                <TeamSwitcher
                                    className="max-sm:hidden"
                                    teamId={teamId}
                                />
                            </>
                        ) : null}
                        {projectId && project?.name ? (
                            <>
                                <ChevronRight
                                    aria-hidden
                                    className="hidden size-3.5 shrink-0 opacity-50 sm:block"
                                />
                                {boardId ? (
                                    <Link
                                        className="min-w-0 truncate text-foreground transition-colors duration-200 ease-[var(--ease-out-quart)] hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                                        params={{ boardId, projectId }}
                                        to="/projects/$projectId/boards/$boardId"
                                    >
                                        {project.name}
                                    </Link>
                                ) : (
                                    <span className="min-w-0 truncate text-foreground">
                                        {project.name}
                                    </span>
                                )}
                                <ProjectSwitcher
                                    projectId={projectId}
                                    teamId={project.team_id}
                                />
                            </>
                        ) : null}
                    </nav>
                ) : null}
            </div>

            {projectId ? (
                <div className="col-span-2 row-start-2 min-w-0 overflow-hidden sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:justify-self-stretch">
                    {/* On sm+ center the nav; on mobile let it scroll from the left. */}
                    <div className="flex min-w-0 sm:justify-center">
                        <ProjectSectionNav
                            boardId={boardId}
                            projectId={projectId}
                        />
                    </div>
                </div>
            ) : null}

            <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-2 sm:col-start-3">
                <CommandPaletteTrigger />
                <NotificationDrawer />
                <UserMenu />
            </div>
        </header>
    );
}
