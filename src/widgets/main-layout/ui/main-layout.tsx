import type { ReactNode } from "react";

import { Outlet, useRouterState } from "@tanstack/react-router";

import { AppShellSeo } from "@/features/app-shell/ui";
import { CommandPalette } from "@/features/command-palette/ui";
import { TaskPeekDrawer } from "@/features/tasks/ui";
import { cn } from "@/shared/lib/utils";
import { SkipToContentLink } from "@/shared/ui/skip-to-content-link";
import { TopBar } from "@/widgets/top-bar";

import { AuthSessionGuard } from "./auth-session-guard";
import { OfflineNotice } from "./offline-notice";

const MAIN_CONTENT_ID = "main-content";

/**
 * The app chrome around a page: the `(main)` layout's child route, or
 * `children` for a page that also has a public frame (`/about`).
 */
export function MainLayoutWidget({ children }: { children?: ReactNode }) {
    return <MainLayoutContent>{children ?? <Outlet />}</MainLayoutContent>;
}

function MainLayoutContent({ children }: { children: ReactNode }) {
    // Use settled location — pending navigations update `location` immediately while
    // home is still painted; flipping layout then strips max-w-6xl for ~1s (board fetch).
    const layoutMode = useRouterState({
        select: (state) => {
            const path =
                state.resolvedLocation?.pathname ?? state.location.pathname;
            // Kanban board only — not backlog / settings / ci-cd / other project pages.
            if (/^\/projects\/[^/]+\/boards\/[^/]+\/?$/.test(path)) {
                return "kanban" as const;
            }
            if (path.startsWith("/projects/")) {
                return "project" as const;
            }
            return "default" as const;
        },
    });

    return (
        <div
            className={cn(
                // overflow-x-clip clips horizontal bleed without a scroll
                // container, so TopBar `sticky top-0` still sticks to the viewport.
                // `hidden` would compute a sticky containing block and unstick the bar.
                "w-full overflow-x-clip",
                layoutMode === "kanban" &&
                    "flex h-dvh flex-col overflow-hidden",
                layoutMode === "project" && "min-h-dvh",
                layoutMode === "default" && "min-h-dvh"
            )}
        >
            <SkipToContentLink targetId={MAIN_CONTENT_ID} />
            <AppShellSeo />
            <AuthSessionGuard />
            {/* The offline notice sticks under the top bar, in view on a scrolled page. */}
            <div className="sticky top-0 z-40 shrink-0">
                <TopBar />
                <OfflineNotice />
            </div>
            <CommandPalette />
            <TaskPeekDrawer />
            {/* The page's one landmark: the root renders none under this layout. */}
            <main
                className={cn(
                    "outline-none [view-transition-name:main-content]",
                    layoutMode === "kanban" && "min-h-0 flex-1 overflow-hidden",
                    layoutMode === "project" && "w-full",
                    layoutMode === "default" && "mx-auto w-full max-w-6xl"
                )}
                id={MAIN_CONTENT_ID}
            >
                {children}
            </main>
        </div>
    );
}
