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

type SkeletonListProperties = {
    frame: keyof typeof FRAMES;
    /** The leading mark of a row: a person's picture or a small dot. */
    leading?: "avatar" | "dot";
    rows?: number;
    /** A search field stands above the list. */
    search?: boolean;
    /** A second, longer line under each row's name. */
    secondLine?: boolean;
};

type SkeletonRegionProperties = {
    children: ReactNode;
    className?: string;
    /** What a screen reader says; "Loading" when left out. */
    label?: string;
};

/** Placeholder for a list of people, Labels, Comments and the like. */
export function SkeletonList({
    frame,
    leading,
    rows = 3,
    search = false,
    secondLine = false,
}: SkeletonListProperties) {
    return (
        <SkeletonRegion className="flex flex-col gap-3">
            {search ? <Skeleton className="h-8 w-full max-w-sm" /> : undefined}
            <div className={FRAMES[frame].list}>
                {Array.from({ length: rows }, (_, index) => (
                    <div
                        className={cn("flex gap-3", FRAMES[frame].row)}
                        key={index}
                    >
                        {leading === "avatar" ? (
                            <Skeleton className="size-8 shrink-0" />
                        ) : undefined}
                        {leading === "dot" ? (
                            <Skeleton className="size-2.5 shrink-0 self-center rounded-full" />
                        ) : undefined}
                        <div className="flex min-h-8 min-w-0 flex-1 flex-col justify-center gap-2">
                            <Skeleton className="h-3.5 w-2/5 max-w-40" />
                            {secondLine ? (
                                <Skeleton className="h-3.5 w-4/5 max-w-lg" />
                            ) : undefined}
                        </div>
                    </div>
                ))}
            </div>
        </SkeletonRegion>
    );
}

/**
 * Wraps the `Skeleton` blocks of one loading place (ADR 0042) and announces
 * it once: the blocks themselves are hidden from screen readers.
 */
export function SkeletonRegion({
    children,
    className,
    label,
}: SkeletonRegionProperties) {
    const { t } = useTranslation("common");
    return (
        <div aria-label={label ?? t("loading")} role="status">
            <div aria-hidden className={className}>
                {children}
            </div>
        </div>
    );
}
