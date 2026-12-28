import type { ReactNode } from "react";

import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/utils";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";

/** The frames of the real lists, so nothing jumps when one arrives. */
const FRAMES = {
    cards: { list: "flex flex-col gap-2", row: "border border-border p-3" },
    panel: {
        list: "divide-y divide-border border border-border bg-card",
        row: "px-3.5 py-2.5",
    },
    people: {
        list: "divide-y divide-border overflow-hidden rounded-xl border border-border/80 bg-card/70 ring-1 ring-foreground/5",
        row: "px-3.5 py-2.5",
    },
    plain: { list: "flex flex-col gap-4", row: "" },
};

/** What stands above a real list. */
const TOOLBARS = {
    checkbox: "h-5 w-32",
    search: "h-8 w-full max-w-sm",
    wideSearch: "h-8 w-full",
};

type SkeletonListProperties = {
    frame: keyof typeof FRAMES;
    /** The leading mark of a row: a person's picture or a small dot. */
    leading?: "avatar" | "dot";
    /** Lines in a row: as many as make it about as tall as a real one. */
    lines?: number;
    rows?: number;
    toolbar?: keyof typeof TOOLBARS;
};

type SkeletonRegionProperties = {
    children: ReactNode;
    className?: string;
    /** Fills the height left in a flex column. */
    fill?: boolean;
    /** What a screen reader says; "Loading" when left out. */
    label?: string;
};

/** Placeholder for a list of people, Labels, Comments and the like. */
export function SkeletonList({
    frame,
    leading,
    lines = 1,
    rows = 3,
    toolbar,
}: SkeletonListProperties) {
    return (
        <SkeletonRegion className="flex flex-col gap-3">
            {toolbar ? <Skeleton className={TOOLBARS[toolbar]} /> : undefined}
            <div className={FRAMES[frame].list}>
                {Array.from({ length: rows }, (_, row) => (
                    <div
                        className={cn("flex gap-3", FRAMES[frame].row)}
                        key={row}
                    >
                        {leading === "avatar" ? (
                            <Skeleton className="size-8 shrink-0" />
                        ) : undefined}
                        {leading === "dot" ? (
                            <Skeleton className="size-2.5 shrink-0 self-center rounded-full" />
                        ) : undefined}
                        <div className="flex min-h-8 min-w-0 flex-1 flex-col justify-center gap-2">
                            {Array.from({ length: lines }, (_, line) => (
                                <Skeleton
                                    className={cn(
                                        "h-3.5",
                                        line === 1
                                            ? "w-4/5 max-w-lg"
                                            : "w-2/5 max-w-40"
                                    )}
                                    key={line}
                                />
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </SkeletonRegion>
    );
}

/**
 * Wraps the `Skeleton` blocks of one loading place (ADR 0042) and says once
 * that it loads; the blocks themselves are hidden from screen readers.
 */
export function SkeletonRegion({
    children,
    className,
    fill = false,
    label,
}: SkeletonRegionProperties) {
    const { t } = useTranslation("common");
    return (
        <div
            className={fill ? "flex min-h-0 flex-1 flex-col" : undefined}
            role="status"
        >
            <span className="sr-only">{label ?? t("loading")}</span>
            <div
                aria-hidden
                className={cn(fill && "min-h-0 flex-1", className)}
            >
                {children}
            </div>
        </div>
    );
}
