import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SavedFilterInput } from "@/features/list/api/saved-filters-provider";

import { isGuest } from "@/features/guest-mode";
import { resolveSavedFiltersProvider } from "@/features/list/api/resolve-saved-filters-provider";
import {
    type SavedFilter,
    sortSavedFilters,
} from "@/features/list/lib/saved-filter";
import { savedFilterKeys } from "@/features/list/model/query-keys";
import { toQueryLoad } from "@/shared/lib/query-load-view";

/**
 * The Project's Saved filters the viewer sees, and saving, changing and
 * deleting them. Each write puts its result in the cache, then refetches:
 * another person may have changed the list meanwhile.
 */
export function useSavedFilters(projectId: string, enabled: boolean) {
    const queryClient = useQueryClient();
    const provider = resolveSavedFiltersProvider(isGuest());
    const queryKey = savedFilterKeys.project(projectId);

    const query = useQuery({
        enabled: Boolean(projectId) && enabled,
        queryFn: () => provider.fetchSavedFilters(projectId),
        queryKey,
    });

    const put = (filter: SavedFilter) => {
        queryClient.setQueryData<SavedFilter[]>(queryKey, (current) =>
            sortSavedFilters([
                ...(current ?? []).filter((item) => item.id !== filter.id),
                filter,
            ])
        );
        void queryClient.invalidateQueries({ queryKey });
    };

    const create = useMutation({
        mutationFn: (input: SavedFilterInput) =>
            provider.createSavedFilter(projectId, input),
        onSuccess: put,
    });

    const update = useMutation({
        mutationFn: ({
            filterId,
            patch,
        }: {
            filterId: string;
            patch: Partial<SavedFilterInput>;
        }) => provider.updateSavedFilter(filterId, patch),
        onSuccess: put,
    });

    const remove = useMutation({
        mutationFn: (filterId: string) => provider.deleteSavedFilter(filterId),
        onSuccess: (_data, filterId) => {
            queryClient.setQueryData<SavedFilter[]>(queryKey, (current) =>
                current?.filter((item) => item.id !== filterId)
            );
            void queryClient.invalidateQueries({ queryKey });
        },
    });

    return {
        create,
        filters: query.data,
        /** A fetch is under way: Retry shows it. */
        isFetching: query.isFetching,
        load: toQueryLoad(query),
        refetch: query.refetch,
        remove,
        update,
    };
}
