import type { NotificationsProvider } from "@/features/notifications/api/notifications-provider";

import { getGuestSandbox } from "@/features/guest-mode";
import {
    countGuestUnreadNotifications,
    listGuestNotifications,
    markAllGuestNotificationsRead,
    markGuestNotificationsRead,
    markGuestNotificationsUnread,
} from "@/features/notifications/api/guest-notifications";
import {
    fetchGuestTaskWatchers,
    setGuestTaskWatch,
} from "@/features/notifications/api/guest-task-watchers";

/** Guest Mode Notifications adapter — the local sandbox; never calls Supabase. */
export const guestNotificationsProvider: NotificationsProvider = {
    async addTaskWatch({ taskId, userId }) {
        setGuestTaskWatch({ taskId, userId, watching: true });
    },

    async countUnread({ projectId }) {
        return countGuestUnreadNotifications(projectId);
    },

    async fetchNotifications({ limit, offset, projectId, q }) {
        return listGuestNotifications({ limit, offset, projectId, q });
    },

    async fetchTaskNavigation({ taskId }) {
        const task = getGuestSandbox()?.tasks.find(
            (entry) => entry.id === taskId
        );
        if (!task) throw new Error("Guest task not found");
        return { boardId: task.boardId, projectId: task.projectId };
    },

    async fetchTaskWatchers({ taskId }) {
        return fetchGuestTaskWatchers({ taskId });
    },

    async markAllRead({ projectId }) {
        markAllGuestNotificationsRead(projectId);
    },

    async markRead(notificationIds) {
        markGuestNotificationsRead(notificationIds);
    },

    async markUnread(notificationIds) {
        markGuestNotificationsUnread(notificationIds);
    },

    async removeTaskWatch({ taskId, userId }) {
        setGuestTaskWatch({ taskId, userId, watching: false });
    },
};
