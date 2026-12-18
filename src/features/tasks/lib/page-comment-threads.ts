import type { TaskComment } from "@/entities/task";

/** Where the next, older page of Comment threads starts. */
export type CommentPageCursor = { createdAt: string; id: string };

/**
 * One page of a Task's Comments: up to `COMMENT_THREADS_PER_PAGE` thread
 * roots, newest first, with every reply of those roots.
 */
export type TaskCommentsPage = {
    /** The page's roots and their replies, oldest first. */
    comments: TaskComment[];
    /** The oldest root of the page, when an older one exists. */
    next: CommentPageCursor | undefined;
    /** Every Comment of the Task, replies included (first page only). */
    total: number | undefined;
};

export const COMMENT_THREADS_PER_PAGE = 20;

/** All loaded pages as one list, oldest first. */
export function flattenCommentPages(
    pages: readonly TaskCommentsPage[]
): TaskComment[] {
    return pages.toReversed().flatMap((page) => page.comments);
}

/**
 * Cuts the page after `cursor` out of a Task's full Comment list: the Guest
 * sandbox holds them all, and pages the way the server does
 * (`fetchTaskCommentsPage`). A reply whose root is gone counts as a root,
 * as `buildCommentThreads` shows it.
 */
export function pageCommentThreads(
    all: readonly TaskComment[],
    cursor: CommentPageCursor | undefined,
    limit: number = COMMENT_THREADS_PER_PAGE
): TaskCommentsPage {
    const ids = new Set(all.map((comment) => comment.id));
    const isRoot = (comment: TaskComment) =>
        !comment.parentId || !ids.has(comment.parentId);
    const older = all
        .filter(
            (comment) =>
                isRoot(comment) && (!cursor || isBefore(comment, cursor))
        )
        .toSorted((a, b) => (isBefore(a, b) ? 1 : -1));
    const roots = older.slice(0, limit);
    const rootIds = new Set(roots.map((root) => root.id));
    const last = roots.at(-1);

    return {
        comments: all
            .filter(
                (comment) =>
                    rootIds.has(comment.id) ||
                    (!isRoot(comment) && rootIds.has(comment.parentId ?? ""))
            )
            .toSorted((a, b) => (isBefore(a, b) ? -1 : 1)),
        next:
            older.length > limit && last
                ? { createdAt: last.createdAt, id: last.id }
                : undefined,
        total: cursor ? undefined : all.length,
    };
}

/** Older first; the same time breaks by id, as the server orders them. */
function isBefore(a: CommentPageCursor, b: CommentPageCursor): boolean {
    const difference = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return difference === 0 ? a.id < b.id : difference < 0;
}
