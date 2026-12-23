import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";

import { PLOTOPS_SITE_NAME } from "@/shared/config/site";
import { cn } from "@/shared/lib/utils";

/**
 * The product's name at the start of the bar, a link to where the visitor
 * starts: Home in the app, the landing page outside it.
 */
export function TopBarBrandLink({
    className,
    to,
}: {
    className?: string;
    to: "/" | "/home";
}) {
    return (
        <Link
            className={cn(
                "shrink-0 font-mono text-sm font-semibold tracking-tight text-foreground transition-colors duration-200 ease-[var(--ease-out-quart)] hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50",
                className
            )}
            to={to}
        >
            {PLOTOPS_SITE_NAME}
        </Link>
    );
}

/**
 * The bar over a page, sticky under the viewport's top edge: the app's top
 * bar and the public About page's header. The caller lays out what is in it.
 * Only the bar's controls go inside: an error or result of one of them goes
 * at the top of the page's `<main>`, since in the sticky bar it would stay
 * pinned over a 375 px screen while the page scrolls.
 */
export function TopBarFrame({
    children,
    className,
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <header
            className={cn(
                "sticky top-0 z-40 border-b border-primary/25 bg-background/90 backdrop-blur-md [view-transition-name:top-bar]",
                className
            )}
        >
            {children}
        </header>
    );
}
