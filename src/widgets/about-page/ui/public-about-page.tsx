import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { AuthLanguageSwitcher } from "@/features/auth/ui";
import { useStartGuestDemo } from "@/features/guest-mode";
import { buildAboutPageSeo } from "@/shared/lib/page-seo-config";
import { usePageSeo } from "@/shared/lib/use-page-seo";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { ChunkLoadFailed } from "@/shared/ui/chunk-load";

import { AboutPageContent } from "./about-page-content";

/**
 * `/about` for a visitor outside the app, and the prerender: a header with
 * the way in (sign in, or the demo, started as the sign-in form starts it)
 * over the page's text. Like the app's top bar, it sticks, and on a phone
 * its buttons take a second row.
 */
export function PublicAboutPage() {
    const { t } = useTranslation(["about", "auth"]);
    const guestDemo = useStartGuestDemo();
    const [demoFailure, setDemoFailure] = useState<
        "chunk-load-failed" | "failed" | undefined
    >();

    usePageSeo(buildAboutPageSeo(t));

    const handleTryDemo = async () => {
        setDemoFailure(undefined);
        const outcome = await guestDemo.start();
        if (outcome === "chunk-load-failed" || outcome === "failed") {
            setDemoFailure(outcome);
        }
    };

    return (
        <div className="flex min-h-dvh w-full min-w-0 flex-col overflow-x-clip">
            <header className="sticky top-0 z-40 border-b border-primary/25 bg-background/90 backdrop-blur-md [view-transition-name:top-bar]">
                <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-2 sm:flex sm:h-12 sm:py-0">
                    <Link
                        className="col-start-1 row-start-1 w-fit shrink-0 font-mono text-sm font-semibold tracking-tight text-foreground transition-colors duration-200 ease-[var(--ease-out-quart)] hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:mr-auto"
                        to="/"
                    >
                        PlotOps
                    </Link>
                    <div className="col-start-2 row-start-1">
                        <AuthLanguageSwitcher />
                    </div>
                    <div className="col-span-2 row-start-2 grid min-w-0 grid-cols-2 gap-2 sm:flex">
                        <Button
                            className="min-w-0"
                            nativeButton={false}
                            render={<Link to="/sign-in" />}
                            variant="outline"
                        >
                            {t("auth:signIn")}
                        </Button>
                        <Button
                            className="min-w-0"
                            disabled={guestDemo.loading}
                            onClick={() => void handleTryDemo()}
                            type="button"
                        >
                            <span className="min-w-0 truncate">
                                {guestDemo.loading
                                    ? t("auth:tryDemoLoading")
                                    : t("publicHeader.tryDemo")}
                            </span>
                        </Button>
                    </div>
                </div>
                {demoFailure ? (
                    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 pb-3">
                        {demoFailure === "chunk-load-failed" ? (
                            <ChunkLoadFailed />
                        ) : (
                            <Alert variant="destructive">
                                <AlertDescription>
                                    {t("auth:errors.generic")}
                                </AlertDescription>
                            </Alert>
                        )}
                    </div>
                ) : undefined}
            </header>

            <div className="mx-auto w-full min-w-0 max-w-6xl [view-transition-name:main-content]">
                <AboutPageContent />
            </div>
        </div>
    );
}
