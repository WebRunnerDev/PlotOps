import { GitBranch } from "lucide-react";

import type { ProjectBuild } from "@/features/ci-cd/model/types";

import { formatRelativeOrAbsolute } from "@/features/ci-cd/lib/format-relative-or-absolute";
import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { BUILD_STATUS_BORDER } from "@/features/ci-cd/model/build-status";
import { BuildStatusBadge } from "@/features/ci-cd/ui/build-status-badge";
import { cn } from "@/shared/lib/utils";

export function BuildRow({
    build,
    locale,
    onSelect,
    openLabel,
    repositoryLabel,
    statusLabel,
}: {
    build: ProjectBuild;
    locale: string;
    onSelect: () => void;
    openLabel: string;
    /** Repo column heading; omitted when the Project has one Repository. */
    repositoryLabel?: string;
    statusLabel: string;
}) {
    return (
        <button
            aria-label={openLabel}
            className={cn(
                "group flex w-full cursor-pointer flex-col gap-2 border-l-2 bg-card/25 px-3 py-3.5 text-left transition-[background-color,transform] duration-300 ease-(--ease-out-expo)",
                "hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:hover:translate-x-0.5",
                BUILD_STATUS_BORDER[build.status],
                isInFlightStatus(build.status) && "bg-amber-500/5"
            )}
            onClick={onSelect}
            type="button"
        >
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                    {repositoryLabel ? (
                        <span
                            className="w-fit max-w-full truncate border border-primary/25 bg-primary/5 px-1.5 py-0.5 font-mono text-code text-primary/90"
                            data-testid="build-repository"
                            title={`${repositoryLabel}: ${build.repositoryName}`}
                        >
                            {build.repositoryName}
                        </span>
                    ) : undefined}
                    <span className="min-w-0 text-ui font-medium wrap-break-word">
                        {build.workflowName}
                    </span>
                    <span className="inline-flex w-fit max-w-full items-center gap-1.5 border border-border/80 bg-background/60 px-1.5 py-0.5 font-mono text-code text-muted-foreground">
                        <GitBranch
                            aria-hidden
                            className="size-3 shrink-0 text-primary/70 transition-transform duration-300 ease-(--ease-out-expo) group-hover:translate-x-0.5"
                        />
                        <span className="min-w-0 truncate">{build.branch}</span>
                    </span>
                </div>
                <BuildStatusBadge build={build} label={statusLabel} />
            </div>
            <p className="line-clamp-2 min-w-0 text-ui leading-snug text-muted-foreground">
                {build.commitMessage}
            </p>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-meta text-muted-foreground/75">
                <span className="shrink-0">{build.commitSha}</span>
                <span className="shrink-0">
                    {formatRelativeOrAbsolute(
                        build.finishedAt ?? build.startedAt,
                        locale
                    )}
                </span>
                {build.summary && build.status === "failure" ? (
                    <span className="min-w-0 truncate text-red-400/90">
                        {build.summary}
                    </span>
                ) : undefined}
            </div>
        </button>
    );
}
