import type { NotificationsProvider } from "@/features/notifications/api/notifications-provider";

import {
    addTaskWatch,
    cleanupNotificationsForUser,
    fetchNotificationsList,
    fetchTaskNavigation,
    fetchTaskWatchers,
    fetchUnreadNotificationsCount,
    markAllNotificationsRead,
    markNotificationsRead,
    markNotificationsUnread,
    removeTaskWatch,
} from "@/features/notifications/api/notifications-api";

/** Real-account Notifications adapter — delegates to the Supabase APIs. */
export const supabaseNotificationsProvider: NotificationsProvider = {
    addTaskWatch,
    countUnread: fetchUnreadNotificationsCount,

    async fetchNotifications({ cleanupFirst, ...page }) {
        if (cleanupFirst) {
            try {
                await cleanupNotificationsForUser();
            } catch {
                // Best-effort retention cleanup before read.
            }
        }
        const { items } = await fetchNotificationsList(page);
        return items;
    },

    fetchTaskNavigation,
    fetchTaskWatchers,
    markAllRead: markAllNotificationsRead,
    markRead: markNotificationsRead,
    markUnread: markNotificationsUnread,
    removeTaskWatch,
};
