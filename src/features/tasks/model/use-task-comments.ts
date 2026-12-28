import {
    skipToken,
    useInfiniteQuery,
    useMutation,
    useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { notificationsKeys } from "@/features/notifications";
import {
    createGuestTaskComment,
    deleteGuestTaskComment,
    fetchGuestTaskComments,
    updateGuestTaskComment,
} from "@/features/tasks/api/guest-task-comments";
import {
    createTaskComment,
    deleteTaskComment,
    fetchTaskCommentsPage,
    updateTaskComment,
} from "@/features/tasks/api/task-comments-api";
import {
    type CommentPageCursor,
    flattenCommentPages,
    pageCommentThreads,
    type TaskCommentsPage,
} from "@/features/tasks/lib/page-comment-threads";

export function useCreateTaskComment(taskId: string, projectId: string) {
    const queryClient = useQueryClient();
    const guest = isGuest();
    const watchersKey = notificationsKeys.taskWatchers({ projectId, taskId });

    return useMutation({
        mutationFn: async (input: {
            body: string;
            parentId?: null | string;
        }) => {
            const { body, parentId } = input;
            if (guest) {
                return createGuestTaskComment({
                    body,
                    parentId,
                    projectId,
                    taskId,
                });
            }

            const { data, error } = await createTaskComment({
                body,
                parentId,
                projectId,
                taskId,
            });
            if (error) throw error;
            if (!data) throw new Error("Comment create returned empty");

            // `comment` + `mention` fan-out: database trigger (ADR 0039).
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: commentsKey(taskId),
            });
            // Comment create auto-enrolls Watch (DB trigger / Guest sandbox).
            void queryClient.invalidateQueries({ queryKey: watchersKey });
        },
    });
}

export function useDeleteTaskComment(taskId: string) {
    const queryClient = useQueryClient();
    const guest = isGuest();

    return useMutation({
        mutationFn: async (commentId: string) => {
            if (guest) {
                deleteGuestTaskComment(commentId);
                return;
            }
            const { error } = await deleteTaskComment(commentId);
            if (error) throw error;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: commentsKey(taskId),
            });
        },
    });
}

/**
 * A Task's Comments, a page of threads at a time: the newest
 * `COMMENT_THREADS_PER_PAGE` threads first, older ones on `loadOlder`.
 * Writes invalidate the key, which refetches every loaded page.
 */
export function useTaskComments(taskId: string | undefined) {
    const guest = isGuest();

    const query = useInfiniteQuery({
        getNextPageParam: (page: TaskCommentsPage) => page.next,
        initialPageParam: undefined as CommentPageCursor | undefined,
        queryFn: taskId
            ? ({ pageParam }) =>
                  guest
                      ? pageCommentThreads(
                            fetchGuestTaskComments(taskId),
                            pageParam
                        )
                      : fetchTaskCommentsPage(taskId, pageParam)
            : skipToken,
        queryKey: commentsKey(taskId ?? ""),
    });

    const pages = query.data?.pages;
    const comments = useMemo(() => flattenCommentPages(pages ?? []), [pages]);

    /**
     * Refetches, then loads older pages until `commentId` is among them or
     * none is left: a Comment a notification names may be in any page.
     */
    const findComment = async (commentId: string) => {
        let result: {
            data?: { pages: TaskCommentsPage[] };
            isError: boolean;
        } = await query.refetch();
        while (
            !result.isError &&
            result.data?.pages.at(-1)?.next &&
            !flattenCommentPages(result.data.pages).some(
                (comment) => comment.id === commentId
            )
        ) {
            result = await query.fetchNextPage();
        }
    };

    return {
        comments,
        findComment,
        hasOlder: query.hasNextPage,
        // A failed older page keeps the list; only a failed load replaces it.
        isError: query.isError && !query.isFetchNextPageError,
        isLoading: query.isLoading,
        isLoadingOlder: query.isFetchingNextPage,
        loadOlder: () => query.fetchNextPage(),
        refetch: () => query.refetch(),
        /** Every Comment of the Task, replies included. */
        total: pages?.[0]?.total ?? comments.length,
    };
}

export function useUpdateTaskComment(taskId: string) {
    const queryClient = useQueryClient();
    const guest = isGuest();

    return useMutation({
        mutationFn: async (input: { body: string; commentId: string }) => {
            if (guest) {
                return updateGuestTaskComment(input.commentId, input.body);
            }

            const { data, error } = await updateTaskComment(
                input.commentId,
                input.body
            );
            if (error) throw error;
            if (!data) throw new Error("Comment update returned empty");

            // New Mentionees are notified by a database trigger (ADR 0039).
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: commentsKey(taskId),
            });
        },
    });
}

function commentsKey(taskId: string) {
    return [...taskKeys.all, "comments", taskId] as const;
}
