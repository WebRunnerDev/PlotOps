import { Link } from "@tanstack/react-router";
import { FolderGit2, ListChecks, Plus, Settings } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "react-loading-skeleton";
import { toast } from "sonner";

import type { Project } from "@/entities/project";

import { canAddProjectToTeam, TEAM_PROJECTS_CAP } from "@/entities/project";
import { useAuth } from "@/features/auth";
import { GitHubReconnectButton } from "@/features/auth/ui";
import { isGuest } from "@/features/guest-mode";
import {
    matchesSearch,
    projectSearchTexts,
} from "@/features/projects/lib/home-search";
import {
    useDeleteProject,
    useProjectsByTeam,
} from "@/features/projects/model/use-projects";
import { AddProjectDialog } from "@/features/projects/ui/add-project-dialog";
import {
    HomeSearchField,
    HomeSearchNoMatches,
} from "@/features/projects/ui/home-search";
import { ProjectCard } from "@/features/projects/ui/project-card";
import { useTeam, useTeamAccess } from "@/features/teams";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/shared/shadcn/ui/card";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/shared/shadcn/ui/empty";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

const PROJECT_SKELETON_COUNT = 4;

type TeamProjectsPageProperties = {
    teamId: string;
};

/** One Team's Projects; `key` starts a new page state (search) per Team. */
export function TeamProjectsPage({ teamId }: TeamProjectsPageProperties) {
    return <TeamProjects key={teamId} teamId={teamId} />;
}

function TeamProjects({ teamId }: TeamProjectsPageProperties) {
    const { t } = useTranslation("home");
    const { githubAccessToken, githubTokenRestoring, user } = useAuth();
    const guest = isGuest();
    const {
        data: team,
        error: teamError,
        isLoading: teamLoading,
    } = useTeam(teamId);
    const {
        canCreateProject,
        canView,
        isError: accessError,
        isLoading: accessLoading,
        isSettled,
    } = useTeamAccess(teamId);
    const {
        data: projects = [],
        error: projectsError,
        isLoading: projectsLoading,
    } = useProjectsByTeam(teamId);
    const deleteProject = useDeleteProject();
    const [isAddOpen, setIsAddOpen] = useState(false);
    const [projectToRemove, setProjectToRemove] = useState<null | Project>(
        null
    );
    const [search, setSearch] = useState("");
    const searchReference = useRef<HTMLInputElement>(null);
    // One card needs no search; a search left from before does not hide it.
    const canSearch = projects.length > 1;
    const query = canSearch ? search.trim() : "";
    const shownProjects = projects.filter((project) =>
        matchesSearch(projectSearchTexts(project), query)
    );

    const isLoading =
        teamLoading ||
        accessLoading ||
        projectsLoading ||
        (!isSettled && !accessError && !teamError);
    const isProjectCapReached = !canAddProjectToTeam(projects.length);
    // Guest Mode creates Projects in the sandbox (no Supabase user).
    const canAddProject = Boolean(canCreateProject && (guest || user));
    // Guest Mode picks from the fake demo account's repos — no GitHub sign-in.
    const showGitHubReconnect = Boolean(
        !guest &&
        canAddProject &&
        !isProjectCapReached &&
        !githubAccessToken &&
        !githubTokenRestoring
    );

    const handleConfirmRemove = async () => {
        if (!projectToRemove) return;
        try {
            await deleteProject.mutateAsync(projectToRemove.id);
            setProjectToRemove(null);
        } catch {
            toast.error(t("removeProjectFailed"));
        }
    };

    if (isLoading) {
        return (
            <div className="flex flex-col gap-8 px-4 py-8">
                <div className="flex flex-col gap-1">
                    <Skeleton width={220} />
                    <Skeleton width={160} />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {Array.from(
                        { length: PROJECT_SKELETON_COUNT },
                        (_, index) => (
                            <Card aria-hidden key={index}>
                                <CardHeader>
                                    <CardTitle>
                                        <Skeleton />
                                    </CardTitle>
                                    <CardDescription>
                                        <Skeleton />
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Skeleton count={2} />
                                </CardContent>
                                <CardFooter>
                                    <Skeleton />
                                </CardFooter>
                            </Card>
                        )
                    )}
                </div>
            </div>
        );
    }

    if (accessError || teamError || !team || (isSettled && !canView)) {
        return (
            <div className="px-4 py-8">
                <Alert variant="destructive">
                    <AlertDescription>{t("teamLoadFailed")}</AlertDescription>
                </Alert>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-8 px-4 py-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                    <h1 className="truncate">{team.name}</h1>
                    <p className="text-body text-muted-foreground">
                        {t("teamProjectsSubtitle")}
                    </p>
                </div>
                <div className="flex flex-col items-stretch gap-2 sm:items-end">
                    {canAddProject && isProjectCapReached ? (
                        <Alert className="max-w-md">
                            <FolderGit2 />
                            <AlertDescription>
                                {t("addProjectCapReached", {
                                    cap: TEAM_PROJECTS_CAP,
                                })}
                            </AlertDescription>
                        </Alert>
                    ) : null}
                    {showGitHubReconnect ? (
                        <Alert className="max-w-md">
                            <FolderGit2 />
                            <AlertDescription>
                                {t("githubRequired")}
                            </AlertDescription>
                        </Alert>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        {canAddProject ? (
                            <Button
                                disabled={isProjectCapReached}
                                onClick={() => setIsAddOpen(true)}
                                type="button"
                            >
                                <Plus data-icon="inline-start" />
                                {t("addProject")}
                            </Button>
                        ) : null}
                        {showGitHubReconnect ? <GitHubReconnectButton /> : null}
                        <Button
                            nativeButton={false}
                            render={
                                <Link
                                    params={{ teamId }}
                                    to="/teams/$teamId/tasks"
                                />
                            }
                            variant="outline"
                        >
                            <ListChecks data-icon="inline-start" />
                            {t("openTeamTasks")}
                        </Button>
                        <Button
                            nativeButton={false}
                            render={
                                <Link
                                    params={{ teamId }}
                                    to="/teams/$teamId/settings"
                                />
                            }
                            variant="outline"
                        >
                            <Settings data-icon="inline-start" />
                            {t("openTeamSettings")}
                        </Button>
                    </div>
                </div>
            </div>

            {projectsError && (
                <Alert variant="destructive">
                    <AlertDescription>{t("projectsError")}</AlertDescription>
                </Alert>
            )}

            {!projectsError && projects.length === 0 && (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <FolderGit2 />
                        </EmptyMedia>
                        <EmptyTitle>{t("teamEmptyProjectsTitle")}</EmptyTitle>
                        <EmptyDescription>
                            {t("teamEmptyProjectsDescription")}
                        </EmptyDescription>
                    </EmptyHeader>
                    {canAddProject ? (
                        <EmptyContent>
                            <Button
                                onClick={() => setIsAddOpen(true)}
                                type="button"
                                variant="outline"
                            >
                                <Plus data-icon="inline-start" />
                                {t("addProject")}
                            </Button>
                        </EmptyContent>
                    ) : null}
                </Empty>
            )}

            {canSearch ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <HomeSearchField
                        className="w-full sm:max-w-sm"
                        inputReference={searchReference}
                        label={t("searchProjectsLabel")}
                        onChange={setSearch}
                        value={search}
                    />
                    <p
                        className="shrink-0 font-mono text-meta text-muted-foreground tabular-nums"
                        role="status"
                    >
                        {t("countProjects", { count: shownProjects.length })}
                    </p>
                </div>
            ) : null}

            {projects.length > 0 && shownProjects.length === 0 ? (
                <HomeSearchNoMatches
                    inputReference={searchReference}
                    onClear={() => setSearch("")}
                    query={query}
                />
            ) : null}

            {shownProjects.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {shownProjects.map((project, index) => (
                        <ProjectCard
                            index={index}
                            isRemoving={
                                deleteProject.isPending &&
                                projectToRemove?.id === project.id
                            }
                            key={project.id}
                            onRemove={setProjectToRemove}
                            project={project}
                        />
                    ))}
                </div>
            )}

            <ConfirmDialog
                cancelLabel={t("removeProjectCancel")}
                confirmLabel={t("removeProjectConfirm")}
                description={t("removeProjectDescription", {
                    name: projectToRemove?.name ?? "",
                })}
                onCancel={() => setProjectToRemove(null)}
                onConfirm={handleConfirmRemove}
                open={projectToRemove !== null}
                pending={deleteProject.isPending}
                title={t("removeProjectTitle")}
            />

            {canAddProject && !isProjectCapReached ? (
                <AddProjectDialog
                    accessToken={githubAccessToken}
                    connectedProjects={projects}
                    onOpenChange={setIsAddOpen}
                    open={isAddOpen}
                    teamId={teamId}
                    userId={user?.id ?? null}
                />
            ) : null}
        </div>
    );
}
