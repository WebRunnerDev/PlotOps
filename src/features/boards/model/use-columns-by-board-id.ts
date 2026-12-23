// Rule: a hook returns each field in the form its sibling hooks use, here
// `useBoardColumns` (`columns`, `isLoading`, `error`, `load`, `refetch`).
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import type { ProjectBoardRecord } from "@/features/boards/model/types";

import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import { groupColumnsByBoardId } from "@/features/boards/lib/group-columns-by-board-id";
import { projectColumnsQuery } from "@/features/boards/model/project-columns-query";
import { isGuest } from "@/features/guest-mode";
import { toQueryLoad } from "@/shared/lib/query-load-view";

/**
 * Loads the columns of every given Board of a Project, keyed by Board id:
 * one request for the whole Project, not one per Board. Until `load` has
 * data every Board's list is empty, so read `load` before reading a list as
 * "no columns" (TASK-322).
 */
export function useColumnsByBoardId(
    projectId: string,
    boards: readonly Pick<ProjectBoardRecord, "id">[]
) {
    const columnsQuery = useQuery(
        projectColumnsQuery(resolveBoardsProvider(isGuest()), projectId)
    );
    const columns = columnsQuery.data;

    const columnsByBoardId = useMemo(
        () => groupColumnsByBoardId(boards, columns),
        [boards, columns]
    );

    return {
        columnsByBoardId,
        error: columnsQuery.error ?? null,
        isLoading: columnsQuery.isLoading,
        load: toQueryLoad(columnsQuery),
        refetch: columnsQuery.refetch,
    };
}
