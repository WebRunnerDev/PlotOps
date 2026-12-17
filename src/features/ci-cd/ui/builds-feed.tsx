import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { ProjectBuild } from "@/features/ci-cd/model/types";
import type { RunFilter } from "@/features/ci-cd/ui/run-filter-bar";

import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { buildKey } from "@/features/ci-cd/model/project-feed";
import { BuildsLoadMoreSentinel } from "@/features/ci-cd/ui/builds-load-more-sentinel";
import { EmptyRuns } from "@/features/ci-cd/ui/empty-runs";
import { RunSection } from "@/features/ci-cd/ui/run-section";
import { appLocale } from "@/shared/lib/app-locale";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type BuildsFeedProperties = {
    builds: ProjectBuild[];
    fetchNextPage: () => Promise<unknown>;
    filter: RunFilter;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    multiRepo: boolean;
    onSelect: (build: ProjectBuild) => void;
    scrollElement: HTMLDivElement | undefined;
    /** Shown above as the Live Signal, so left out of the list. */
    signalBuild: ProjectBuild | undefined;
};

/** The runs that pass the filter: live ones, then history, page by page. */
export function BuildsFeed({
    builds,
    fetchNextPage,
    filter,
    hasNextPage,
    isFetchingNextPage,
    multiRepo,
    onSelect,
    scrollElement,
    signalBuild,
}: BuildsFeedProperties) {
    const { t } = useTranslation("board");
    const locale = appLocale();

    const filteredBuilds = useMemo(() => {
        if (filter === "all") return builds;
        if (filter === "failure") {
            return builds.filter((build) => build.status === "failure");
        }
        return builds.filter((build) => isInFlightStatus(build.status));
    }, [builds, filter]);

    const listedBuilds = useMemo(() => {
        if (!signalBuild) return filteredBuilds;
        const signalKey = buildKey(signalBuild);
        return filteredBuilds.filter((build) => buildKey(build) !== signalKey);
    }, [filteredBuilds, signalBuild]);

    const { historyBuilds, liveBuilds } = useMemo(() => {
        const live: ProjectBuild[] = [];
        const history: ProjectBuild[] = [];
        for (const build of listedBuilds) {
            if (isInFlightStatus(build.status)) live.push(build);
            else history.push(build);
        }
        return { historyBuilds: history, liveBuilds: live };
    }, [listedBuilds]);

    return (
        <>
            {filteredBuilds.length === 0 &&
            !hasNextPage &&
            !isFetchingNextPage ? (
                <EmptyRuns
                    filtered={builds.length > 0}
                    idleLabel={t("cicd.emptyIdle")}
                    message={
                        builds.length === 0
                            ? t("cicd.empty")
                            : t("cicd.emptyFilter")
                    }
                    prompt={t("cicd.emptyPrompt")}
                    title={
                        builds.length === 0
                            ? t("cicd.emptyTitle")
                            : t("cicd.emptyFilterTitle")
                    }
                    workflowsLabel={t("cicd.emptyWorkflows")}
                />
            ) : (
                <>
                    {liveBuilds.length > 0 || historyBuilds.length > 0 ? (
                        <>
                            {liveBuilds.length > 0 ? (
                                <RunSection
                                    builds={liveBuilds}
                                    locale={locale}
                                    onSelect={onSelect}
                                    openLogsLabel={(branch) =>
                                        t("cicd.openLogs", { branch })
                                    }
                                    repositoryLabel={
                                        multiRepo
                                            ? t("cicd.repository")
                                            : undefined
                                    }
                                    scrollElement={scrollElement}
                                    startDelayMs={200}
                                    statusLabel={(status) =>
                                        t(`cicd.status.${status}`)
                                    }
                                    title={t("cicd.sections.live")}
                                />
                            ) : undefined}

                            {historyBuilds.length > 0 ? (
                                <RunSection
                                    builds={historyBuilds}
                                    locale={locale}
                                    onSelect={onSelect}
                                    openLogsLabel={(branch) =>
                                        t("cicd.openLogs", { branch })
                                    }
                                    repositoryLabel={
                                        multiRepo
                                            ? t("cicd.repository")
                                            : undefined
                                    }
                                    scrollElement={scrollElement}
                                    startDelayMs={
                                        liveBuilds.length > 0 ? 280 : 200
                                    }
                                    statusLabel={(status) =>
                                        t(`cicd.status.${status}`)
                                    }
                                    title={t("cicd.sections.history")}
                                />
                            ) : undefined}
                        </>
                    ) : signalBuild &&
                      filteredBuilds.length === 1 ? undefined : (
                        <EmptyRuns
                            filtered={builds.length > 0}
                            idleLabel={t("cicd.emptyIdle")}
                            message={t("cicd.emptyFilter")}
                            prompt={t("cicd.emptyPrompt")}
                            title={t("cicd.emptyFilterTitle")}
                            workflowsLabel={t("cicd.emptyWorkflows")}
                        />
                    )}

                    {hasNextPage || isFetchingNextPage ? (
                        <div className="relative flex flex-col items-center gap-2 py-4">
                            <BuildsLoadMoreSentinel
                                enabled={hasNextPage && !isFetchingNextPage}
                                onVisible={() => {
                                    void fetchNextPage();
                                }}
                            />
                            {isFetchingNextPage ? (
                                <div className="flex items-center gap-2 font-mono text-meta text-muted-foreground uppercase tracking-[0.12em]">
                                    <Spinner className="size-4" />
                                    <span>{t("cicd.loadingMore")}</span>
                                </div>
                            ) : undefined}
                        </div>
                    ) : undefined}
                </>
            )}
        </>
    );
}
