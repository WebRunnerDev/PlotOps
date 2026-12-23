import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { AuthLanguageSwitcher } from "@/features/auth/ui";
import { useStartGuestDemo } from "@/features/guest-mode";
import { GuestDemoStartFailure } from "@/features/guest-mode/ui";
import { buildAboutPageSeo } from "@/shared/lib/page-seo-config";
import { usePageSeo } from "@/shared/lib/use-page-seo";
import { Button } from "@/shared/shadcn/ui/button";
import { SkipToContentLink } from "@/shared/ui/skip-to-content-link";
import { TopBarBrandLink, TopBarFrame } from "@/shared/ui/top-bar-frame";

import { AboutPageContent } from "./about-page-content";

const MAIN_CONTENT_ID = "main-content";

/**
 * `/about` for a visitor outside the app, and the prerender: a header with
 * the way in (sign in, or the demo, started as the sign-in form starts it)
 * over the page's text. Like the app's top bar, it sticks, and on a phone
 * its buttons take a second row. The page is the one main landmark (the
 * root renders none for `/about`), with a skip link to it before the header.
 */
export function PublicAboutPage() {
    const { t } = useTranslation(["about", "auth"]);
    const guestDemo = useStartGuestDemo();

    usePageSeo(buildAboutPageSeo(t));

    return (
        <div className="flex min-h-dvh w-full min-w-0 flex-col overflow-x-clip">
            <SkipToContentLink targetId={MAIN_CONTENT_ID} />
            <TopBarFrame>
                <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-2 sm:flex sm:h-12 sm:py-0">
                    <TopBarBrandLink
                        className="col-start-1 row-start-1 w-fit sm:mr-auto"
                        to="/"
                    />
                    <div className="col-start-2 row-start-1">
                        {/* As tall as the buttons beside it. */}
                        <AuthLanguageSwitcher className="h-8 items-center" />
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
                            onClick={() => void guestDemo.start()}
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
            </TopBarFrame>

            <main
                className="mx-auto w-full min-w-0 max-w-6xl outline-none [view-transition-name:main-content]"
                id={MAIN_CONTENT_ID}
            >
                {guestDemo.failure ? (
                    // In the page, not the sticky header, so it scrolls away;
                    // focus brings it into view below the header and takes
                    // the visitor who pressed the button to it. Above the
                    // hero's glow, which reaches up over it.
                    <div
                        className="relative z-10 scroll-mt-28 px-4 pt-4 outline-none"
                        ref={focusOnMount}
                        tabIndex={-1}
                    >
                        <GuestDemoStartFailure failure={guestDemo.failure} />
                    </div>
                ) : undefined}
                <AboutPageContent />
            </main>
        </div>
    );
}

/** A ref that focuses its element once, when it mounts. */
function focusOnMount(element: HTMLElement | null) {
    element?.focus();
}
