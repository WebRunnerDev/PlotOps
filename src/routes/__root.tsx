import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import {
    createRootRouteWithContext,
    Outlet,
    useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

import type { AuthContextValue } from "@/features/auth";

import { cn } from "@/shared";
import { GridPattern } from "@/shared/shadcn";
import { NotFoundPage } from "@/widgets/not-found";

export type RouterContext = {
    auth: Pick<AuthContextValue, "isLoading" | "profileNamesComplete" | "user">;
    queryClient: QueryClient;
};

/**
 * The `(main)` layout puts its top bar before its own `<main>`; so does
 * `/about` when it opens inside the app chrome (`inAppShell`).
 */
const APP_SHELL_ROUTE_ID = "/(main)";

function RootChrome({ children }: { children: ReactNode }) {
    // One main landmark per page, and not around a top bar: the app shell
    // renders its own; every other page (sign-in, invite, legal) gets it here.
    const inAppShell = useRouterState({
        select: (state) =>
            state.matches.some(
                (match) =>
                    match.routeId === APP_SHELL_ROUTE_ID ||
                    (match.routeId === "/about" && match.context.inAppShell)
            ),
    });
    const Landmark = inAppShell ? "div" : "main";

    return (
        <>
            <Landmark className="min-h-screen">
                <div className="min-h-screen">{children}</div>
                <GridPattern
                    className={cn(
                        "stroke-grid/40 -z-50 [view-transition-name:page-backdrop]",
                        "mask-[radial-gradient(ellipse_at_center,white,transparent_80%)]"
                    )}
                    height={32}
                    width={32}
                    x={-1}
                    y={-1}
                />
            </Landmark>
            <TanStackRouterDevtools />
        </>
    );
}

function RootLayout() {
    return (
        <RootChrome>
            <Outlet />
        </RootChrome>
    );
}

function RootNotFound() {
    return (
        <RootChrome>
            <NotFoundPage />
        </RootChrome>
    );
}

export const Route = createRootRouteWithContext<RouterContext>()({
    component: RootLayout,
    notFoundComponent: RootNotFound,
});
