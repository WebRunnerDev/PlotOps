import type { ReactNode } from "react";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type {
    BuildsRepository,
    BuildsStats,
    BuildStatus,
    ProjectBuild,
} from "@/features/ci-cd/model/types";

import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { isOnDefaultBranch } from "@/features/ci-cd/model/project-feed";
import { BuildStatusBadge } from "@/features/ci-cd/ui/build-status-badge";
import { cn } from "@/shared/lib/utils";

type BuildsSummaryProperties = {
    builds: ProjectBuild[];
    repositoriesById: ReadonlyMap<string, BuildsRepository>;
    /** The one Repository in view; undefined while several are. */
    singleRepository: BuildsRepository | undefined;
    stats: BuildsStats | undefined;
};

/** Default branch, failed and running cells. */
export function BuildsSummary({
    builds,
    repositoriesById,
    singleRepository,
    stats,
}: BuildsSummaryProperties) {
    const { t } = useTranslation("board");
    const defaultBranchLabel = singleRepository
        ? t("cicd.summary.defaultBranch", {
              branch: singleRepository.defaultBranch,
          })
        : t("cicd.summary.defaultBranches");

    // Repo-wide when `stats` has landed; the loaded pages are only a first
    // paint so the cells are not blank on the very first render.
    const summary = useMemo(() => {
        const onDefault =
            stats?.defaultBranchBuild ??
            builds.find((build) => isOnDefaultBranch(build, repositoriesById));
        const failed =
            stats?.failure ??
            builds.filter((build) => build.status === "failure").length;
        const running =
            stats?.running ??
            builds.filter((build) => isInFlightStatus(build.status)).length;
        return { failed, onDefault, running };
    }, [builds, repositoriesById, stats]);

    return (
        <section
            aria-label={t("cicd.summary.label")}
            className="relative motion-reveal grid grid-cols-1 gap-px border border-border bg-border [animation-delay:140ms] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]"
        >
            <SummaryCell
                label={defaultBranchLabel}
                monoLabel={singleRepository !== undefined}
            >
                {summary.onDefault ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <StatusPulse status={summary.onDefault.status} />
                        <BuildStatusBadge
                            build={summary.onDefault}
                            label={t(`cicd.status.${summary.onDefault.status}`)}
                        />
                        {singleRepository ? undefined : (
                            <span className="min-w-0 truncate font-mono text-meta text-muted-foreground">
                                {summary.onDefault.repositoryName}
                                {" · "}
                                {summary.onDefault.branch}
                            </span>
                        )}
                    </div>
                ) : (
                    <span className="font-mono text-ui text-muted-foreground">
                        {t("cicd.summary.noDefaultRun")}
                    </span>
                )}
            </SummaryCell>
            <SummaryCell label={t("cicd.summary.failed")}>
                <span
                    className={cn(
                        "font-heading text-[clamp(2rem,1rem+2.5vw,2.75rem)] font-bold leading-none tracking-[-0.045em] tabular-nums",
                        summary.failed > 0
                            ? "text-red-400"
                            : "text-muted-foreground/40"
                    )}
                >
                    {String(summary.failed).padStart(2, "0")}
                </span>
            </SummaryCell>
            <SummaryCell label={t("cicd.summary.running")}>
                <span
                    className={cn(
                        "font-heading text-[clamp(2rem,1rem+2.5vw,2.75rem)] font-bold leading-none tracking-[-0.045em] tabular-nums",
                        summary.running > 0
                            ? "text-amber-300 cicd-status-breathe"
                            : "text-muted-foreground/40"
                    )}
                >
                    {String(summary.running).padStart(2, "0")}
                </span>
            </SummaryCell>
        </section>
    );
}

function StatusPulse({ status }: { status: BuildStatus }) {
    return (
        <span
            aria-hidden
            className={cn(
                "size-2 shrink-0",
                status === "success" && "bg-emerald-400",
                status === "failure" && "bg-red-500",
                status === "running" && "bg-amber-400 cicd-status-breathe",
                status === "queued" && "bg-muted-foreground/50"
            )}
        />
    );
}

function SummaryCell({
    children,
    label,
    monoLabel = false,
}: {
    children: ReactNode;
    label: string;
    monoLabel?: boolean;
}) {
    return (
        <div className="flex min-w-0 flex-col items-start gap-2.5 bg-card/60 px-4 py-4 backdrop-blur-sm sm:px-5 sm:py-5">
            <p
                className={cn(
                    "text-meta uppercase tracking-[0.12em] text-muted-foreground",
                    monoLabel && "font-mono tracking-[0.08em] normal-case"
                )}
            >
                {label}
            </p>
            {children}
        </div>
    );
}
