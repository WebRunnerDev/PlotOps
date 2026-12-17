import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

type BacklogSectionAccent = "active" | "draft" | "history" | "pool";

/** A section's frame; the rail on its left tells its kind. */
export function BacklogSectionShell({
    accent,
    children,
    className,
    header,
    id,
    labelledBy,
    style,
}: {
    accent: BacklogSectionAccent;
    children: ReactNode;
    className?: string;
    header: ReactNode;
    id?: string;
    labelledBy?: string;
    style?: CSSProperties;
}) {
    return (
        <section
            aria-labelledby={labelledBy}
            className={cn(
                "overflow-hidden rounded-none border bg-card/50",
                accent === "active" &&
                    "border-primary/40 shadow-[inset_3px_0_0_0_var(--color-primary)]",
                accent === "draft" &&
                    "border-border shadow-[inset_3px_0_0_0_color-mix(in_oklab,var(--muted-foreground)_40%,transparent)]",
                accent === "pool" &&
                    "border-border shadow-[inset_3px_0_0_0_color-mix(in_oklab,var(--border)_100%,transparent)]",
                accent === "history" && "border-border/80 bg-card/30",
                id && "scroll-mt-16",
                className
            )}
            id={id}
            style={style}
        >
            {header}
            {children}
        </section>
    );
}
