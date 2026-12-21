import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { BuildsStats, ProjectBuild } from "@/features/ci-cd/model/types";

import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { cn } from "@/shared/lib/utils";

export type RunFilter = "all" | "failure" | "running";

type RunFilterBarProperties = {
    builds: ProjectBuild[];
    onChange: (value: RunFilter) => void;
    stats: BuildsStats | undefined;
    value: RunFilter;
};

/** All / Failed / Running, with how many runs each one holds. */
export function RunFilterBar({
    builds,
    onChange,
    stats,
    value,
}: RunFilterBarProperties) {
    const { t } = useTranslation("board");
    const filterCounts = useMemo(
        () => ({
            all: stats?.total ?? builds.length,
            failure:
                stats?.failure ??
                builds.filter((build) => build.status === "failure").length,
            running:
                stats?.running ??
                builds.filter((build) => isInFlightStatus(build.status)).length,
        }),
        [builds, stats]
    );

    return (
        <div
            aria-label={t("cicd.filters.label")}
            className="relative motion-reveal flex flex-wrap gap-1 border border-border bg-card/40 p-1 [animation-delay:180ms]"
            role="group"
        >
            {(
                [
                    ["all", t("cicd.filters.all")],
                    ["failure", t("cicd.filters.failed")],
                    ["running", t("cicd.filters.running")],
                ] as const
            ).map(([option, label]) => {
                const active = value === option;
                const count = filterCounts[option];
                return (
                    <button
                        aria-pressed={active}
                        className={cn(
                            "flex min-w-0 flex-1 items-center justify-center gap-2 px-3 py-2.5 font-mono text-meta uppercase tracking-[0.12em] transition-[color,background-color,box-shadow] duration-300 ease-(--ease-out-expo)",
                            "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            active
                                ? "bg-background text-foreground shadow-[inset_0_-2px_0_0_var(--primary)]"
                                : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                        )}
                        key={option}
                        onClick={() => {
                            onChange(option);
                        }}
                        type="button"
                    >
                        <span>{label}</span>
                        <span
                            className={cn(
                                "tabular-nums",
                                active
                                    ? "text-primary"
                                    : "text-muted-foreground/60"
                            )}
                        >
                            {count}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
