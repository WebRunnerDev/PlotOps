import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";

import { getPageTransitionTypes } from "@/shared/lib/page-transitions";

import { RouteErrorFallback } from "./route-error-fallback";
import { routeTree } from "./routeTree.gen";

export function createAppRouter(queryClient: QueryClient) {
    return createRouter({
        context: {
            auth: {
                isLoading: true,
                profileNamesComplete: false,
                user: null,
            },
            queryClient,
        },
        defaultErrorComponent: RouteErrorFallback,
        // Hovering or focusing a link loads the route's code and starts its
        // loader. React Query owns the data's freshness, so the router asks
        // the loader every time rather than keeping its own 30 s cache.
        defaultPreload: "intent",
        defaultPreloadStaleTime: 0,
        defaultViewTransition: {
            types: getPageTransitionTypes,
        },
        routeTree,
    });
}

declare module "@tanstack/react-router" {
    interface Register {
        router: ReturnType<typeof createAppRouter>;
    }
}
