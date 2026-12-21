import { GitBranch } from "lucide-react";

import type { BuildStatus, ProjectBuild } from "@/features/ci-cd/model/types";

import { formatRelativeOrAbsolute } from "@/features/ci-cd/lib/format-relative-or-absolute";
import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { BUILD_STATUS_BORDER } from "@/features/ci-cd/model/build-status";
import { cn } from "@/shared/lib/utils";

const STATUS_WORD: Record<BuildStatus, string> = {
    failure: "text-red-400",
    queued: "text-muted-foreground",
    running: "text-amber-300",
    success: "text-emerald-400",
};

/** The run to look at first, as a banner that opens its logs. */
export function LiveSignal({
    build,
    locale,
    onDefault,
    onOpen,
    openLabel,
    showRepository,
    signalLabel,
    statusLabel,
}: {
    build: ProjectBuild;
    locale: string;
    /** The run is on its Repository's default branch. */
    onDefault: boolean;
    onOpen: () => void;
    openLabel: string;
    showRepository: boolean;
    signalLabel: string;
    statusLabel: string;
}) {
    const live = isInFlightStatus(build.status);

    return (
        <button
            aria-label={openLabel}
            className={cn(
                "group relative motion-reveal flex w-full cursor-pointer flex-col overflow-hidden border border-border border-l-2 bg-card/50 text-left backdrop-blur-sm transition-[border-color,background-color] duration-300 ease-(--ease-out-expo) [animation-delay:100ms]",
                "hover:bg-card/80 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                BUILD_STATUS_BORDER[build.status],
                live && "cicd-live-scan",
                !live &&
                    build.status === "failure" &&
                    "cicd-live-scan cicd-live-scan-failure"
            )}
            onClick={onOpen}
            type="button"
        >
            <div className="relative grid min-w-0 gap-5 p-4 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-8 sm:p-6">
                <div className="flex min-w-0 flex-col gap-2">
                    <p className="font-mono text-meta text-primary uppercase tracking-[0.14em]">
                        {signalLabel}
                    </p>
                    <p
                        className={cn(
                            "font-heading text-[clamp(1.75rem,0.8rem+3vw,2.75rem)] font-bold leading-none tracking-[-0.04em] uppercase",
                            STATUS_WORD[build.status],
                            live && "cicd-status-breathe"
                        )}
                    >
                        {statusLabel}
                    </p>
                </div>

                <div className="flex min-w-0 flex-col justify-center gap-2.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="min-w-0 text-h3 wrap-break-word text-foreground">
                            {build.workflowName}
                        </span>
                        {onDefault ? (
                            <span className="shrink-0 border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-meta text-primary uppercase tracking-[0.1em]">
                                {build.branch}
                            </span>
                        ) : undefined}
                    </div>
                    {showRepository ? (
                        <span className="min-w-0 truncate font-mono text-code text-primary/90">
                            {build.repositoryName}
                        </span>
                    ) : undefined}
                    <span className="inline-flex w-fit max-w-full items-center gap-1.5 border border-border/80 bg-background/70 px-1.5 py-0.5 font-mono text-code text-muted-foreground">
                        <GitBranch
                            aria-hidden
                            className="size-3 shrink-0 text-primary/70 transition-transform duration-300 ease-(--ease-out-expo) group-hover:translate-x-0.5"
                        />
                        <span className="min-w-0 truncate">{build.branch}</span>
                    </span>
                    <p className="line-clamp-2 max-w-xl text-ui text-muted-foreground">
                        {build.commitMessage}
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-meta text-muted-foreground/75">
                        <span>{build.commitSha}</span>
                        <span>
                            {formatRelativeOrAbsolute(
                                build.finishedAt ?? build.startedAt,
                                locale
                            )}
                        </span>
                    </div>
                </div>
            </div>
        </button>
    );
}
