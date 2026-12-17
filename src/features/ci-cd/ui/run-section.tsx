import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";

import type { BuildStatus, ProjectBuild } from "@/features/ci-cd/model/types";

import { buildKey } from "@/features/ci-cd/model/project-feed";
import { useScrollMargin } from "@/features/ci-cd/model/use-scroll-margin";
import { BuildRow } from "@/features/ci-cd/ui/build-row";
import { cn } from "@/shared/lib/utils";

/** Rows that play the reveal animation before virtualization takes over. */
const REVEAL_ROWS = 8;

/** Collapsed BuildRow height — refined by `measureElement` once mounted. */
const ROW_ESTIMATE_PX = 112;

const ROW_OVERSCAN = 6;

export function RunSection({
    builds,
    locale,
    onSelect,
    openLogsLabel,
    repositoryLabel,
    scrollElement,
    startDelayMs,
    statusLabel,
    title,
}: {
    builds: ProjectBuild[];
    locale: string;
    onSelect: (build: ProjectBuild) => void;
    openLogsLabel: (branch: string) => string;
    repositoryLabel?: string;
    scrollElement: HTMLDivElement | undefined;
    startDelayMs: number;
    statusLabel: (status: BuildStatus) => string;
    title: string;
}) {
    const listReference = useRef<HTMLUListElement>(null);
    const scrollMargin = useScrollMargin(scrollElement, listReference);

    const virtualizer = useVirtualizer({
        count: builds.length,
        estimateSize: () => ROW_ESTIMATE_PX,
        getItemKey: (index) => {
            const build = builds[index];
            return build ? buildKey(build) : index;
        },
        // eslint-disable-next-line unicorn/no-null -- the virtualizer's contract
        getScrollElement: () => scrollElement ?? null,
        overscan: ROW_OVERSCAN,
        scrollMargin,
    });

    return (
        <section className="relative flex min-w-0 flex-col gap-3">
            <div className="motion-reveal flex min-w-0 items-baseline justify-between gap-3">
                <h2 className="font-mono text-meta text-muted-foreground uppercase tracking-[0.14em]">
                    {title}
                </h2>
                <span className="font-mono text-meta text-muted-foreground/50 tabular-nums">
                    {String(builds.length).padStart(2, "0")}
                </span>
            </div>
            <ul
                className="relative border border-border"
                ref={listReference}
                style={{ height: virtualizer.getTotalSize() }}
            >
                {virtualizer.getVirtualItems().map((row) => {
                    const build = builds[row.index];
                    if (!build) return;
                    // Only the first screenful animates in — rows that mount
                    // while scrolling should not replay the reveal.
                    const revealed = row.index < REVEAL_ROWS;
                    return (
                        <li
                            className={cn(
                                "absolute inset-x-0 top-0",
                                row.index > 0 && "border-t border-border"
                            )}
                            data-index={row.index}
                            key={row.key}
                            ref={virtualizer.measureElement}
                            style={{
                                // The reveal animation owns `transform` on the
                                // inner wrapper, so row placement stays here.
                                transform: `translateY(${row.start - scrollMargin}px)`,
                            }}
                        >
                            <div
                                className={cn(revealed && "motion-reveal")}
                                style={{
                                    animationDelay: revealed
                                        ? `${startDelayMs + row.index * 40}ms`
                                        : undefined,
                                }}
                            >
                                <BuildRow
                                    build={build}
                                    locale={locale}
                                    onSelect={() => {
                                        onSelect(build);
                                    }}
                                    openLabel={openLogsLabel(build.branch)}
                                    repositoryLabel={repositoryLabel}
                                    statusLabel={statusLabel(build.status)}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
