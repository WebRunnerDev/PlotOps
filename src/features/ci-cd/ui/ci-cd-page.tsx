import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { RepositoryFilter } from "@/features/ci-cd/model/project-feed";
import type {
    BuildsRepository,
    ProjectBuild,
} from "@/features/ci-cd/model/types";
import type { RunFilter } from "@/features/ci-cd/ui/run-filter-bar";

import { useAuth } from "@/features/auth";
import { canFetchProjectBuilds } from "@/features/ci-cd/lib/can-fetch-project-builds";
import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { pickSignalBuild } from "@/features/ci-cd/lib/pick-signal-build";
import {
    ALL_REPOSITORIES,
    filterBuildsByRepository,
    isOnDefaultBranch,
    pickRepositoryStats,
} from "@/features/ci-cd/model/project-feed";
import { useBuildsStats } from "@/features/ci-cd/model/use-builds-stats";
import { useProjectBuilds } from "@/features/ci-cd/model/use-project-builds";
import { BuildLogDialog } from "@/features/ci-cd/ui/build-log-dialog";
import { BuildsFeed } from "@/features/ci-cd/ui/builds-feed";
import { BuildsSummary } from "@/features/ci-cd/ui/builds-summary";
import { CiCdAlerts } from "@/features/ci-cd/ui/ci-cd-alerts";
import { CiCdHeader } from "@/features/ci-cd/ui/ci-cd-header";
import { CiCdLoading } from "@/features/ci-cd/ui/ci-cd-loading";
import { LiveSignal } from "@/features/ci-cd/ui/live-signal";
import { RepositoryFilterBar } from "@/features/ci-cd/ui/repository-filter-bar";
import { RunFilterBar } from "@/features/ci-cd/ui/run-filter-bar";
import { isGuest } from "@/features/guest-mode";
import { useProject, useProjectAccess } from "@/features/projects";
import { appLocale } from "@/shared/lib/app-locale";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";

type CiCdPageProperties = {
    projectId: string;
};

/**
 * CI/CD: loads the runs of every Repository and holds what the sections
 * share. The filters live here, not in their bars: a load error unmounts the
 * feed, and they keep their choice when it comes back. The sections hold no
 * state, so a change of height above a list always re-renders the list too
 * (see `useScrollMargin`).
 */
export function CiCdPage({ projectId }: CiCdPageProperties) {
    const { t } = useTranslation("board");
    const locale = appLocale();
    const { githubAccessToken, githubTokenRestoring } = useAuth();
    const guest = isGuest();
    const {
        canView,
        isLoading: accessLoading,
        isSettled,
    } = useProjectAccess(projectId);
    const { data: project, isLoading: projectLoading } = useProject(projectId);
    const repositories = useMemo<BuildsRepository[]>(
        () =>
            (project?.repositories ?? []).map((repository) => ({
                defaultBranch: repository.github_default_branch,
                fullName: repository.github_full_name,
                id: repository.id,
            })),
        [project?.repositories]
    );
    const repositoriesById = useMemo(
        () =>
            new Map(
                repositories.map((repository) => [repository.id, repository])
            ),
        [repositories]
    );
    const hasRepositories = repositories.length > 0;
    const multiRepo = repositories.length > 1;
    const canFetchBuilds = canFetchProjectBuilds({
        githubAccessToken,
        isGuest: guest,
        projectId,
        repositoryCount: repositories.length,
    });
    const {
        builds: projectBuilds,
        error: buildsError,
        failedRepositoryIds,
        fetchNextPage,
        hasNextPage,
        isFetching: buildsFetching,
        isFetchingNextPage,
        isLoading: buildsLoading,
    } = useProjectBuilds(projectId, repositories);
    const { stats: projectStats } = useBuildsStats(projectId, repositories);
    // State, not a ref: the lists read the scroller during their own first
    // layout pass, which runs before React attaches this parent's ref. With
    // cached builds the page and lists mount in one commit, and a ref would
    // leave the virtualizers without a viewport — empty lists until reload.
    const [scrollElement, setScrollElement] = useState<HTMLDivElement>();
    const attachScroller = useCallback((node: HTMLDivElement | null) => {
        setScrollElement(node ?? undefined);
    }, []);
    const [selectedBuild, setSelectedBuild] = useState<
        ProjectBuild | undefined
    >();
    const [filter, setFilter] = useState<RunFilter>("all");
    const [repositoryFilterChoice, setRepositoryFilter] =
        useState<RepositoryFilter>(ALL_REPOSITORIES);
    // A Repository unlinked while filtered falls back to the whole feed.
    const repositoryFilter =
        multiRepo && repositoriesById.has(repositoryFilterChoice)
            ? repositoryFilterChoice
            : ALL_REPOSITORIES;
    const filteredRepository = repositoriesById.get(repositoryFilter);

    const builds = useMemo(
        () => filterBuildsByRepository(projectBuilds, repositoryFilter),
        [projectBuilds, repositoryFilter]
    );
    const stats = pickRepositoryStats(projectStats, repositoryFilter);
    // One branch name only when one Repository is in view; across several
    // the cell reports the most urgent of their default branches.
    const singleRepository =
        filteredRepository ?? (multiRepo ? undefined : repositories[0]);

    const failedRepositoryNames = useMemo(
        () =>
            failedRepositoryIds.flatMap((id) => {
                const repository = repositoriesById.get(id);
                return repository ? [repository.fullName] : [];
            }),
        [failedRepositoryIds, repositoriesById]
    );

    const signalBuild = useMemo(
        () => pickSignalBuild(builds, repositoriesById),
        [builds, repositoriesById]
    );

    const isBootstrapping = projectLoading || accessLoading;
    const isBuildsPending = canFetchBuilds
        ? buildsLoading
        : hasRepositories && githubTokenRestoring;
    const repoLabel = hasRepositories
        ? repositories.map((repository) => repository.fullName).join(" · ")
        : project?.name;

    if (isBootstrapping || isBuildsPending) {
        return <CiCdLoading />;
    }

    if (!project || (isSettled && !canView)) {
        return (
            <div className="relative mx-auto flex h-full w-full max-w-6xl flex-col gap-4 px-4 py-8">
                <Alert variant="destructive">
                    <AlertDescription>{t("projectError")}</AlertDescription>
                </Alert>
            </div>
        );
    }

    return (
        <div
            className="scrollbar-board relative mx-auto flex h-full w-full min-w-0 max-w-6xl flex-col gap-8 overflow-y-auto px-4 py-8 sm:gap-10 sm:py-10"
            ref={attachScroller}
        >
            <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 -top-8 h-80 bg-auth-atmosphere opacity-90 sm:-top-10 sm:h-112"
            />

            <CiCdHeader
                refreshing={
                    buildsFetching && !buildsLoading && !isFetchingNextPage
                }
                repoLabel={repoLabel}
            />

            <CiCdAlerts
                buildsError={buildsError}
                canFetchBuilds={canFetchBuilds}
                failedRepositoryNames={failedRepositoryNames}
                hasRepositories={hasRepositories}
                projectId={projectId}
            />

            {canFetchBuilds && !buildsError ? (
                <>
                    {signalBuild ? (
                        <LiveSignal
                            build={signalBuild}
                            locale={locale}
                            onDefault={isOnDefaultBranch(
                                signalBuild,
                                repositoriesById
                            )}
                            onOpen={() => {
                                setSelectedBuild(signalBuild);
                            }}
                            openLabel={t("cicd.openLogs", {
                                branch: signalBuild.branch,
                            })}
                            showRepository={multiRepo}
                            signalLabel={
                                isInFlightStatus(signalBuild.status)
                                    ? t("cicd.signal.live")
                                    : t("cicd.signal.branch", {
                                          branch: signalBuild.branch,
                                      })
                            }
                            statusLabel={t(`cicd.status.${signalBuild.status}`)}
                        />
                    ) : undefined}

                    <BuildsSummary
                        builds={builds}
                        repositoriesById={repositoriesById}
                        singleRepository={singleRepository}
                        stats={stats}
                    />

                    {multiRepo ? (
                        <RepositoryFilterBar
                            allLabel={t("cicd.repoFilters.all")}
                            label={t("cicd.repoFilters.label")}
                            onChange={setRepositoryFilter}
                            repositories={repositories}
                            value={repositoryFilter}
                        />
                    ) : undefined}

                    <RunFilterBar
                        builds={builds}
                        onChange={setFilter}
                        stats={stats}
                        value={filter}
                    />

                    <BuildsFeed
                        builds={builds}
                        fetchNextPage={fetchNextPage}
                        filter={filter}
                        hasNextPage={hasNextPage}
                        isFetchingNextPage={isFetchingNextPage}
                        multiRepo={multiRepo}
                        onSelect={setSelectedBuild}
                        scrollElement={scrollElement}
                        signalBuild={signalBuild}
                    />
                </>
            ) : undefined}

            <BuildLogDialog
                build={selectedBuild}
                onClose={() => {
                    setSelectedBuild(undefined);
                }}
                open={selectedBuild !== undefined}
                projectId={projectId}
                repository={
                    selectedBuild
                        ? repositoriesById.get(selectedBuild.repositoryId)
                        : undefined
                }
                showRepository={multiRepo}
            />
        </div>
    );
}
