import {
    keepPreviousData,
    useInfiniteQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";

import type { ListPage } from "@/features/list/model/types";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveListProvider } from "@/features/list/api/resolve-list-provider";
import {
    LIST_PAGE_SIZE,
    type ListQuery,
    toListRpcArguments,
    toListSearch,
} from "@/features/list/lib/list-query";

/**
 * The List's results, a page at a time. While a changed query loads, the
 * previous results stay on screen (`isPlaceholderData`).
 */
export function useListTasks(
    projectId: string,
    query: ListQuery,
    enabled: boolean
) {
    const provider = resolveListProvider(isGuest());
    const today = toListRpcArguments(query, new Date()).p_today;

    return useInfiniteQuery({
        enabled: Boolean(projectId) && enabled,
        getNextPageParam: (lastPage: ListPage, pages: ListPage[]) => {
            const loaded = pages.reduce(
                (total, page) => total + page.tasks.length,
                0
            );
            // The total, not a short page, says when the List ends.
            return lastPage.tasks.length > 0 && loaded < lastPage.total
                ? loaded
                : undefined;
        },
        initialPageParam: 0,
        placeholderData: keepPreviousData,
        queryFn: ({ pageParam }) =>
            provider.fetchListPage({
                limit: LIST_PAGE_SIZE,
                now: new Date(),
                offset: pageParam,
                projectId,
                query,
            }),
        queryKey: taskKeys.list(projectId, toListSearch(query), today),
    });
}

/** Reloads every List query of a Project, e.g. after the Task panel closes. */
export function useRefreshList(projectId: string) {
    const queryClient = useQueryClient();
    return useCallback(() => {
        void queryClient.invalidateQueries({
            queryKey: taskKeys.listAll(projectId),
        });
    }, [projectId, queryClient]);
}
