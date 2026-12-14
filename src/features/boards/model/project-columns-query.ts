import { queryOptions } from "@tanstack/react-query";

import type { BoardsProvider } from "@/features/boards/api/boards-provider";

import { boardKeys } from "@/features/boards/model/query-keys";

/**
 * The one request for the columns of every Board of a Project. Its key sits
 * under the Project's column prefix, so `invalidateBoardColumns` (column
 * edits, Realtime) refreshes it with the per-Board queries.
 */
export function projectColumnsQuery(
    provider: Pick<BoardsProvider, "fetchProjectColumns">,
    projectId: string
) {
    return queryOptions({
        enabled: Boolean(projectId),
        queryFn: () => provider.fetchProjectColumns(projectId),
        queryKey: boardKeys.projectColumns(projectId),
    });
}
