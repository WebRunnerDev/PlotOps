import type { TaskActivityEvent } from "@/entities/task";

import { fetchGuestTaskActivity } from "@/features/tasks/api/guest-task-activity";
import { fetchTaskActivity } from "@/features/tasks/api/task-activity-api";

/** Activity data seam for Guest vs Supabase resolution: one read, no writes. */
type TaskActivityProvider = {
    fetchTaskActivity(taskId: string): Promise<TaskActivityEvent[]>;
};

const guestTaskActivityProvider: TaskActivityProvider = {
    async fetchTaskActivity(taskId) {
        return fetchGuestTaskActivity(taskId);
    },
};

const supabaseTaskActivityProvider: TaskActivityProvider = {
    async fetchTaskActivity(taskId) {
        const { data, error } = await fetchTaskActivity(taskId);
        if (error) throw error;
        return data ?? [];
    },
};

/** Pick the Activity provider for the current session. */
export function resolveTaskActivityProvider(
    isGuest: boolean
): TaskActivityProvider {
    return isGuest ? guestTaskActivityProvider : supabaseTaskActivityProvider;
}
