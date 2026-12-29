import type { TaskCommentsProvider } from "@/features/tasks/api/task-comments-provider";

import {
    createGuestTaskComment,
    deleteGuestTaskComment,
    fetchGuestTaskComments,
    updateGuestTaskComment,
} from "@/features/tasks/api/guest-task-comments";
import { pageCommentThreads } from "@/features/tasks/lib/page-comment-threads";

/** Guest Mode Comments adapter — the local sandbox; never calls Supabase. */
export const guestTaskCommentsProvider: TaskCommentsProvider = {
    async createComment(input) {
        return createGuestTaskComment(input);
    },

    async deleteComment(commentId) {
        deleteGuestTaskComment(commentId);
    },

    async fetchCommentsPage(taskId, cursor) {
        return pageCommentThreads(fetchGuestTaskComments(taskId), cursor);
    },

    async updateComment(commentId, body) {
        return updateGuestTaskComment(commentId, body);
    },
};
