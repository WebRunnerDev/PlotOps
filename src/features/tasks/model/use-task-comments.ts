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
import { resolveTaskCommentsProvider } from "@/features/tasks/api/resolve-task-comments-provider";
import {
    type CommentPageCursor,
    flattenCommentPages,
    type TaskCommentsPage,
} from "@/features/tasks/lib/page-comment-threads";

export function useCreateTaskComment(taskId: string, projectId: string) {
    const queryClient = useQueryClient();
    const provider = resolveTaskCommentsProvider(isGuest());
    const watchersKey = notificationsKeys.taskWatchers({ projectId, taskId });

    return useMutation({
        mutationFn: (input: { body: string; parentId?: null | string }) =>
            provider.createComment({ ...input, projectId, taskId }),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: taskKeys.comments(taskId),
            });
            // Comment create auto-enrolls Watch (DB trigger / Guest sandbox).
            void queryClient.invalidateQueries({ queryKey: watchersKey });
        },
    });
}

export function useDeleteTaskComment(taskId: string) {
    const queryClient = useQueryClient();
    const provider = resolveTaskCommentsProvider(isGuest());

    return useMutation({
        mutationFn: (commentId: string) => provider.deleteComment(commentId),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: taskKeys.comments(taskId),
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
    const provider = resolveTaskCommentsProvider(isGuest());

    const query = useInfiniteQuery({
        getNextPageParam: (page: TaskCommentsPage) => page.next,
        initialPageParam: undefined as CommentPageCursor | undefined,
        queryFn: taskId
            ? ({ pageParam }) => provider.fetchCommentsPage(taskId, pageParam)
            : skipToken,
        queryKey: taskKeys.comments(taskId ?? ""),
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
    const provider = resolveTaskCommentsProvider(isGuest());

    return useMutation({
        mutationFn: (input: { body: string; commentId: string }) =>
            provider.updateComment(input.commentId, input.body),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: taskKeys.comments(taskId),
            });
        },
    });
}
