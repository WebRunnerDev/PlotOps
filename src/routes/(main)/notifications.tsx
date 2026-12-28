import { createFileRoute } from "@tanstack/react-router";

import { parseNotificationsSearch } from "@/features/notifications";
import { NotificationsPage } from "@/features/notifications/ui";

export const Route = createFileRoute("/(main)/notifications")({
    component: NotificationsRoute,
    validateSearch: parseNotificationsSearch,
});

function NotificationsRoute() {
    const search = Route.useSearch();
    return <NotificationsPage search={search} />;
}
