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
    listResultsKey,
} from "@/features/list/lib/list-query";
import { toIsoDate } from "@/features/tasks";

/**
 * The List's results, a page at a time. While a changed query loads, the
 * previous results stay on screen (`isPlaceholderData`). The key and the
 * fetch read one `today`: a refetch after midnight still asks for the day its
 * cache entry is filed under. Columns stay out of the key (`listResultsKey`).
 */
export function useListTasks(
    projectId: string,
    query: ListQuery,
    enabled: boolean
) {
    const provider = resolveListProvider(isGuest());
    const today = toIsoDate(new Date());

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
                offset: pageParam,
                projectId,
                query,
                today,
            }),
        queryKey: taskKeys.list(projectId, listResultsKey(query), today),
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
