// Rule: a hook returns each field in the form its sibling hooks use, here
// `useBoardColumns` (`columns`, `isLoading`, `error`, `load`). This one still
// returns a bare Map (TASK-322).
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import type {
    BoardColumn,
    ProjectBoardRecord,
} from "@/features/boards/model/types";

import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import { groupColumnsByBoardId } from "@/features/boards/lib/group-columns-by-board-id";
import { projectColumnsQuery } from "@/features/boards/model/project-columns-query";
import { isGuest } from "@/features/guest-mode";

/**
 * Loads the columns of every given Board of a Project, keyed by Board id:
 * one request for the whole Project, not one per Board.
 */
export function useColumnsByBoardId(
    projectId: string,
    boards: readonly Pick<ProjectBoardRecord, "id">[]
): Map<string, BoardColumn[]> {
    const { data: columns } = useQuery(
        projectColumnsQuery(resolveBoardsProvider(isGuest()), projectId)
    );

    return useMemo(
        () => groupColumnsByBoardId(boards, columns),
        [boards, columns]
    );
}
