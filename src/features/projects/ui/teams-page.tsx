import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "react-loading-skeleton";

import { countOwnedTeams, TEAMS_OWNED_CAP } from "@/entities/team";
import { useAuth } from "@/features/auth";
import { useIsGuest } from "@/features/guest-mode";
import { GuestMcpCard } from "@/features/mcp-showcase/ui";
import {
    matchesSearch,
    projectSearchTexts,
} from "@/features/projects/lib/home-search";
import { buildHomeAllProjects } from "@/features/projects/model/build-home-all-projects";
import { useProjects } from "@/features/projects/model/use-projects";
import {
    HomeSearchField,
    HomeSearchNoMatches,
} from "@/features/projects/ui/home-search";
import { ProjectCard } from "@/features/projects/ui/project-card";
import { useTeams } from "@/features/teams";
import {
    CreateTeamDialog,
    HomeEmptyPreview,
    TeamCard,
} from "@/features/teams/ui";
import {
    isBlockingQueryFailure,
    isWaitingQuery,
    toQueryLoad,
} from "@/shared/lib/query-load-view";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Card,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/shared/shadcn/ui/card";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
} from "@/shared/shadcn/ui/empty";

const SKELETON_COUNT = 4;

type HomeView = "all-projects" | "teams";

export function TeamsPage() {
    const { t } = useTranslation("home");
    const navigate = useNavigate();
    const { user } = useAuth();
    const guest = useIsGuest();
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [view, setView] = useState<HomeView>("teams");
    /** `undefined` until the first search: cards then reveal one by one. */
    const [search, setSearch] = useState<string>();
    const searchReference = useRef<HTMLInputElement>(null);
    const {
        data: teams = [],
        isError: teamsError,
        isLoading: teamsLoading,
    } = useTeams();
    const projectsQuery = useProjects();
    const {
        data: projects = [],
        isError: projectsError,
        isLoading: projectsLoading,
    } = projectsQuery;

    const ownedTeamCount = user ? countOwnedTeams(teams, user.id) : 0;
    const isOwnedTeamCapReached = ownedTeamCount >= TEAMS_OWNED_CAP;

    const teamNameById = new Map(teams.map((team) => [team.id, team.name]));
    const allProjectRows = buildHomeAllProjects(projects, teamNameById);

    const isTeamsView = view === "teams";
    const isLoading = isTeamsView
        ? teamsLoading
        : projectsLoading || teamsLoading;
    const isError = isTeamsView ? teamsError : projectsError;
    const itemCount = isTeamsView ? teams.length : allProjectRows.length;

    // One card needs no search; a search left from before does not hide it.
    const canSearch = teams.length + projects.length > 1;
    const query = canSearch ? (search ?? "").trim() : "";
    const isSearching = query !== "";
    const shownTeams = teams.filter((team) =>
        matchesSearch([team.name], query)
    );
    // In the Teams view Projects show only as search results.
    const shownProjectRows =
        isTeamsView && !isSearching
            ? []
            : allProjectRows.filter(({ project, teamName }) =>
                  matchesSearch(
                      isTeamsView
                          ? projectSearchTexts(project)
                          : [...projectSearchTexts(project), teamName],
                      query
                  )
              );
    const projectsLoad = toQueryLoad(projectsQuery);
    const isProjectSearchPending =
        isTeamsView && isSearching && isWaitingQuery(projectsLoad);
    const isProjectSearchFailed =
        isTeamsView && isSearching && isBlockingQueryFailure(projectsLoad);
    const hasNoMatches =
        isSearching &&
        itemCount > 0 &&
        !isLoading &&
        !isProjectSearchPending &&
        !isProjectSearchFailed &&
        shownProjectRows.length === 0 &&
        (!isTeamsView || shownTeams.length === 0);
    const countLabel = [
        ...(isTeamsView ? [t("countTeams", { count: shownTeams.length })] : []),
        ...(!isTeamsView || (isSearching && projectsLoad.hasData)
            ? [t("countProjects", { count: shownProjectRows.length })]
            : []),
    ].join(" · ");
    const revealStyle = (index: number) =>
        search === undefined
            ? { animationDelay: `${220 + index * 70}ms` }
            : undefined;

    return (
        <div className="relative flex min-w-0 flex-col gap-10 wrap-break-word px-4 py-8 sm:gap-12 sm:py-10">
            <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 -top-4 h-64 bg-auth-atmosphere opacity-90 sm:-top-6 sm:h-80"
            />

            <header className="relative flex min-w-0 flex-col gap-6 sm:gap-8">
                <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
                    <div className="flex min-w-0 flex-col gap-3 motion-reveal sm:gap-4">
                        <p className="font-mono text-meta text-primary uppercase tracking-[0.14em]">
                            {t("eyebrow")}
                        </p>
                        <h1 className="max-w-[12ch] text-[clamp(2.25rem,1rem+4.5vw,3.75rem)] font-heading font-bold leading-[0.95] tracking-[-0.045em] text-foreground text-balance">
                            {isTeamsView ? t("title") : t("viewAllProjects")}
                        </h1>
                        <div aria-hidden className="h-px w-14 bg-primary/70" />
                        <p className="max-w-md text-body text-muted-foreground">
                            {isTeamsView
                                ? t("subtitle")
                                : t("allProjectsSubtitle")}
                        </p>
                    </div>

                    {isTeamsView ? (
                        <div className="motion-reveal flex shrink-0 flex-col items-start gap-2 self-start [animation-delay:120ms] sm:items-end sm:self-end">
                            <Button
                                disabled={isOwnedTeamCapReached}
                                onClick={() => setIsCreateOpen(true)}
                                type="button"
                            >
                                <Plus data-icon="inline-start" />
                                {t("createTeam")}
                            </Button>
                            {isOwnedTeamCapReached ? (
                                <p className="max-w-xs text-meta text-muted-foreground sm:text-right">
                                    {t("createTeamCapReached", {
                                        cap: TEAMS_OWNED_CAP,
                                    })}
                                </p>
                            ) : undefined}
                        </div>
                    ) : undefined}
                </div>

                <div className="flex min-w-0 flex-col gap-3 motion-reveal [animation-delay:160ms] sm:flex-row sm:items-center sm:justify-between">
                    {/* Full width on phones: `flex-1` buttons in a `w-fit` group
                        size from a 0 basis and cut "All projects" (BUG-176). */}
                    <div
                        aria-label={t("homeViewLabel")}
                        className="inline-flex w-full max-w-full min-w-0 rounded-none border border-border p-0.5 sm:w-fit"
                        role="group"
                    >
                        {(
                            [
                                ["teams", t("viewTeams")],
                                ["all-projects", t("viewAllProjects")],
                            ] as const
                        ).map(([value, label]) => (
                            <Button
                                aria-pressed={view === value}
                                className={cn(
                                    "min-w-0 flex-1 rounded-none px-3 sm:flex-none",
                                    view === value && "pointer-events-none"
                                )}
                                key={value}
                                onClick={() => {
                                    setView(value);
                                }}
                                size="sm"
                                type="button"
                                variant={view === value ? "secondary" : "ghost"}
                            >
                                <span className="truncate">{label}</span>
                            </Button>
                        ))}
                    </div>

                    {isLoading || isError ? undefined : (
                        <p
                            className="font-mono text-meta text-muted-foreground tabular-nums"
                            role="status"
                        >
                            {countLabel}
                        </p>
                    )}
                </div>

                {canSearch ? (
                    <HomeSearchField
                        className="w-full motion-reveal [animation-delay:200ms] sm:max-w-sm"
                        inputReference={searchReference}
                        label={
                            isTeamsView
                                ? t("searchTeamsLabel")
                                : t("searchProjectsLabel")
                        }
                        onChange={setSearch}
                        value={search ?? ""}
                    />
                ) : undefined}
            </header>

            {guest ? (
                <GuestMcpCard className="relative motion-reveal [animation-delay:200ms]" />
            ) : undefined}

            <div className="relative flex min-w-0 flex-col gap-4">
                {isLoading && (
                    <div
                        aria-busy="true"
                        aria-live="polite"
                        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                        role="status"
                    >
                        {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                            <Card
                                aria-hidden
                                className="motion-reveal rounded-none"
                                key={index}
                                style={{
                                    animationDelay: `${200 + index * 60}ms`,
                                }}
                            >
                                <CardHeader>
                                    <CardTitle>
                                        <Skeleton />
                                    </CardTitle>
                                    <CardDescription>
                                        <Skeleton />
                                    </CardDescription>
                                </CardHeader>
                            </Card>
                        ))}
                    </div>
                )}

                {isError && !isLoading && (
                    <Alert
                        className="motion-reveal [animation-delay:200ms]"
                        variant="destructive"
                    >
                        <AlertDescription>
                            {isTeamsView ? t("teamsError") : t("projectsError")}
                        </AlertDescription>
                    </Alert>
                )}

                {isTeamsView &&
                    !isLoading &&
                    !isError &&
                    teams.length === 0 && (
                        <div className="motion-reveal flex flex-col items-center gap-8 border border-dashed border-border bg-card/30 px-4 py-10 [animation-delay:200ms] sm:gap-10 sm:px-8 sm:py-14">
                            <HomeEmptyPreview />
                            <Empty className="border-0 p-0">
                                <EmptyHeader>
                                    <EmptyTitle className="font-heading text-h3 tracking-tight">
                                        {t("emptyTitle")}
                                    </EmptyTitle>
                                    <EmptyDescription className="text-body">
                                        {t("emptyDescription")}
                                    </EmptyDescription>
                                </EmptyHeader>
                                <EmptyContent>
                                    <Button
                                        onClick={() => setIsCreateOpen(true)}
                                        type="button"
                                    >
                                        <Plus data-icon="inline-start" />
                                        {t("createTeam")}
                                    </Button>
                                </EmptyContent>
                            </Empty>
                        </div>
                    )}

                {!isTeamsView &&
                    !isLoading &&
                    !isError &&
                    allProjectRows.length === 0 && (
                        <div className="motion-reveal flex flex-col items-center gap-8 border border-dashed border-border bg-card/30 px-4 py-10 [animation-delay:200ms] sm:gap-10 sm:px-8 sm:py-14">
                            <HomeEmptyPreview />
                            <Empty className="border-0 p-0">
                                <EmptyHeader>
                                    <EmptyTitle className="font-heading text-h3 tracking-tight">
                                        {t("allProjectsEmptyTitle")}
                                    </EmptyTitle>
                                    <EmptyDescription className="text-body">
                                        {t("allProjectsEmptyDescription")}
                                    </EmptyDescription>
                                </EmptyHeader>
                            </Empty>
                        </div>
                    )}

                {hasNoMatches ? (
                    <HomeSearchNoMatches
                        inputReference={searchReference}
                        onClear={() => {
                            setSearch("");
                        }}
                        query={query}
                    />
                ) : undefined}

                {isTeamsView && !isLoading && shownTeams.length > 0 && (
                    <ul className="grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 sm:gap-4">
                        {shownTeams.map((team, index) => (
                            <li
                                className="motion-reveal min-w-0"
                                key={team.id}
                                style={revealStyle(index)}
                            >
                                <TeamCard index={index} team={team} />
                            </li>
                        ))}
                    </ul>
                )}

                {isProjectSearchFailed && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            {t("projectsError")}
                        </AlertDescription>
                    </Alert>
                )}

                {isProjectSearchPending && (
                    <div role="status">
                        <span className="sr-only">
                            {t("searchLoadingProjects")}
                        </span>
                        <div aria-hidden>
                            <Skeleton height={88} />
                        </div>
                    </div>
                )}

                {isTeamsView && !isLoading && shownProjectRows.length > 0 && (
                    <h2 className="pt-2 text-h3">
                        {t("searchProjectsInTeams")}
                    </h2>
                )}

                {!isLoading && shownProjectRows.length > 0 && (
                    <ul className="grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 sm:gap-4">
                        {shownProjectRows.map(
                            ({ project, teamName }, index) => (
                                <li
                                    className="motion-reveal min-w-0"
                                    key={project.id}
                                    style={revealStyle(index)}
                                >
                                    <ProjectCard
                                        index={index}
                                        project={project}
                                        teamName={teamName || undefined}
                                    />
                                </li>
                            )
                        )}
                    </ul>
                )}
            </div>

            <CreateTeamDialog
                onCreated={(teamId) => {
                    void navigate({
                        params: { teamId },
                        to: "/teams/$teamId",
                    });
                }}
                onOpenChange={setIsCreateOpen}
                open={isCreateOpen}
            />
        </div>
    );
}
