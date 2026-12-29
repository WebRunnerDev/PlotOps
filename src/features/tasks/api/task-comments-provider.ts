import type { TaskComment } from "@/entities/task";
import type {
    CommentPageCursor,
    TaskCommentsPage,
} from "@/features/tasks/lib/page-comment-threads";

/**
 * Comments data seam for Guest vs Supabase resolution. Creating one also
 * enrolls its author as a Watcher, on both sides.
 */
export type TaskCommentsProvider = {
    createComment(input: {
        body: string;
        parentId?: null | string;
        projectId: string;
        taskId: string;
    }): Promise<TaskComment>;
    deleteComment(commentId: string): Promise<void>;
    fetchCommentsPage(
        taskId: string,
        cursor: CommentPageCursor | undefined
    ): Promise<TaskCommentsPage>;
    updateComment(commentId: string, body: string): Promise<TaskComment>;
};
