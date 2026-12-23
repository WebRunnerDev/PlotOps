import { createFileRoute, redirect } from "@tanstack/react-router";

import { mainAppRouteGate } from "@/features/auth";
import { MainLayoutWidget } from "@/widgets/main-layout/ui/main-layout";

export const Route = createFileRoute("/(main)")({
    beforeLoad: async ({ context, location }) => {
        if ((await mainAppRouteGate({ context, location })) === "no-access") {
            throw redirect({ to: "/sign-in" });
        }
    },
    component: RouteComponent,
});

function RouteComponent() {
    return <MainLayoutWidget />;
}
