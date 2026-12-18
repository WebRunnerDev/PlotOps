import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { isAuthEntryPath, shouldCoverAuthEntry } from "@/app/auth-entry-cover";
import {
    getGitHubAccessToken,
    rewriteAuthEntryLocation,
    subscribeGitHubAccessToken,
    useAuth,
} from "@/features/auth";
import { clearGitQueryCache } from "@/features/git-integration";
import { sprintsTaskPort } from "@/features/sprints";
import {
    taskMediaImageSourceResolver,
    TaskSprintsPortProvider,
} from "@/features/tasks";
import { safeGetItem } from "@/shared/lib/safe-storage";
import { Toaster } from "@/shared/shadcn/ui/sonner";
import { ImageSourceResolverProvider } from "@/shared/ui/rich-text-editor";
import {
    BootScreen,
    useBootPresence,
    useBootVisible,
} from "@/widgets/boot-screen";
import { PreviewBanner } from "@/widgets/preview-banner";

import { queryClient, router } from "./router";

export function AppRouter() {
    const auth = useAuth();
    const { t } = useTranslation("auth");
    const showBoot = useBootVisible(auth.isLoading, auth.bootError);
    const [authEntryResolved, setAuthEntryResolved] = useState(false);
    // Effects key on the id: on tab focus auth-js emits SIGNED_IN
    // (_recoverAndRefresh), and USER_UPDATED, each with a new `user` object
    // for the same user; that must not reload every route.
    const userId = auth.user?.id;

    useEffect(() => {
        if (!userId) {
            clearGitQueryCache(queryClient);
        }
    }, [userId]);

    // Mount the router under the boot cover as soon as auth settled so `/` can
    // redirect to `/home` while BootScreen still paints. Swapping Boot →
    // Router (AnimatePresence mode=wait) flashed LoginForm.
    useEffect(() => {
        if (auth.isLoading || showBoot) return;

        if (!userId) {
            setAuthEntryResolved(true);
            return;
        }

        rewriteAuthEntryLocation({
            hasUser: true,
            pendingConsentPath: safeGetItem(
                "sessionStorage",
                "plotops_pending_oauth_consent"
            ),
            pendingInviteToken: safeGetItem(
                "sessionStorage",
                "plotops_pending_invite"
            ),
        });

        const releaseIfPastEntry = () => {
            if (!isAuthEntryPath(router.state.location.pathname)) {
                setAuthEntryResolved(true);
            }
        };

        setAuthEntryResolved(false);
        releaseIfPastEntry();
        const unsubscribe = router.subscribe("onResolved", releaseIfPastEntry);
        void router.invalidate().then(releaseIfPastEntry);

        return unsubscribe;
    }, [auth.isLoading, auth.profileNamesComplete, showBoot, userId]);

    useEffect(() => {
        return subscribeGitHubAccessToken(() => {
            if (!getGitHubAccessToken()) {
                clearGitQueryCache(queryClient);
            }
        });
    }, []);

    const mountApp = !auth.isLoading && !auth.bootError;
    const showCover = shouldCoverAuthEntry({
        authEntryResolved,
        hasUser: Boolean(auth.user),
        showBoot: showBoot || auth.isLoading,
    });
    const covers = useBootPresence(
        showCover,
        auth.bootError ? "boot-error" : "boot"
    );

    if (mountApp && auth.user && !authEntryResolved) {
        rewriteAuthEntryLocation({
            hasUser: true,
            pendingConsentPath: safeGetItem(
                "sessionStorage",
                "plotops_pending_oauth_consent"
            ),
            pendingInviteToken: safeGetItem(
                "sessionStorage",
                "plotops_pending_invite"
            ),
        });
    }

    return (
        <>
            {mountApp ? (
                <QueryClientProvider client={queryClient}>
                    <TaskSprintsPortProvider port={sprintsTaskPort}>
                        <ImageSourceResolverProvider
                            value={taskMediaImageSourceResolver}
                        >
                            <RouterProvider
                                context={{
                                    auth: {
                                        isLoading: auth.isLoading,
                                        profileNamesComplete:
                                            auth.profileNamesComplete,
                                        user: auth.user,
                                    },
                                    queryClient,
                                }}
                                router={router}
                            />
                        </ImageSourceResolverProvider>
                    </TaskSprintsPortProvider>
                    <Toaster />
                </QueryClientProvider>
            ) : null}

            {/* The error cover enters while the loading one plays its exit. */}
            {covers.map((cover) => (
                <BootScreen
                    className="fixed inset-0 z-100"
                    error={
                        cover.key === "boot-error"
                            ? {
                                  message:
                                      auth.bootErrorReason === "oauth"
                                          ? t("boot.oauthFailed")
                                          : t("boot.title"),
                                  onRetry: auth.retryBoot,
                                  retryLabel: t("boot.retry"),
                              }
                            : undefined
                    }
                    exiting={cover.exiting}
                    key={cover.key}
                />
            ))}

            <PreviewBanner />
        </>
    );
}
