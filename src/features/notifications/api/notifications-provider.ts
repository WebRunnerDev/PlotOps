import type {
    Notification,
    TaskWatcher,
} from "@/features/notifications/model/types";

/**
 * Notifications and Watchers data seam for Guest vs Supabase resolution.
 * Realtime stays in the hooks: a Guest Session opens no channel.
 */
export type NotificationsProvider = {
    /** Without `userId`, the viewer's own Watch. */
    addTaskWatch(input: {
        projectId: string;
        taskId: string;
        userId?: string;
    }): Promise<void>;
    countUnread(input: { projectId?: string }): Promise<number>;
    fetchNotifications(input: {
        /** Drop expired rows first, where a server keeps them. */
        cleanupFirst: boolean;
        limit: number;
        offset: number;
        projectId?: string;
        q?: string;
    }): Promise<Notification[]>;
    /** The Board and Project a Notification's Task opens in. */
    fetchTaskNavigation(input: {
        taskId: string;
    }): Promise<{ boardId: string; projectId: string }>;
    fetchTaskWatchers(input: {
        projectId: string;
        taskId: string;
    }): Promise<{ isWatching: boolean; watchers: TaskWatcher[] }>;
    markAllRead(input: { projectId?: string }): Promise<void>;
    markRead(notificationIds: string[]): Promise<void>;
    markUnread(notificationIds: string[]): Promise<void>;
    /** Without `userId`, the viewer's own Watch. */
    removeTaskWatch(input: { taskId: string; userId?: string }): Promise<void>;
};
