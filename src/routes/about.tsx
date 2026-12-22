import { createFileRoute } from "@tanstack/react-router";

import { mainAppRouteGate } from "@/features/auth";
import { AboutPageContent, PublicAboutPage } from "@/widgets/about-page";
import { MainLayoutWidget } from "@/widgets/main-layout/ui/main-layout";

/**
 * Open to everyone, and prerendered: a visitor who may enter the app (signed
 * in, or a Guest) reads it inside the app chrome, after the checks the
 * `(main)` layout runs; everyone else gets the public frame: crawlers, and a
 * visitor whose session has died (those checks sign it out).
 */
export const Route = createFileRoute("/about")({
    beforeLoad: async ({ context, location }) => ({
        inAppShell: (await mainAppRouteGate({ context, location })) === "app",
    }),
    component: AboutPage,
});

function AboutPage() {
    const { inAppShell } = Route.useRouteContext();

    return inAppShell ? (
        <MainLayoutWidget>
            <AboutPageContent />
        </MainLayoutWidget>
    ) : (
        <PublicAboutPage />
    );
}
