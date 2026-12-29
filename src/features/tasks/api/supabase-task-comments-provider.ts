import type { TaskCommentsProvider } from "@/features/tasks/api/task-comments-provider";

import {
    createTaskComment,
    deleteTaskComment,
    fetchTaskCommentsPage,
    updateTaskComment,
} from "@/features/tasks/api/task-comments-api";

/**
 * Real-account Comments adapter — delegates to the Supabase APIs. The
 * `comment` and `mention` fan-out is a database trigger's (ADR 0039).
 */
export const supabaseTaskCommentsProvider: TaskCommentsProvider = {
    async createComment(input) {
        const { data, error } = await createTaskComment(input);
        if (error) throw error;
        if (!data) throw new Error("Comment create returned empty");
        return data;
    },

    async deleteComment(commentId) {
        const { error } = await deleteTaskComment(commentId);
        if (error) throw error;
    },

    async fetchCommentsPage(taskId, cursor) {
        return fetchTaskCommentsPage(taskId, cursor);
    },

    async updateComment(commentId, body) {
        const { data, error } = await updateTaskComment(commentId, body);
        if (error) throw error;
        if (!data) throw new Error("Comment update returned empty");
        return data;
    },
};
