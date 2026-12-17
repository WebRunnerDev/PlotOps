import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { useTasksUiStore } from "@/entities/task";
import { resolveCachedTaskBoardId } from "@/features/tasks/lib/resolve-cached-task-board-id";
import { useArchivedTasks } from "@/features/tasks/model/use-archived-tasks";
import { useBoardTasks } from "@/features/tasks/model/use-board-tasks";
import { useProjectTasks } from "@/features/tasks/model/use-project-tasks";

/**
 * The Task the drawer shows: the selected one, from its Board's Tasks or the
 * Board's archive. A selected Task of another Board opens that Board instead.
 */
export function useTaskDrawerTask({
    boardId,
    projectId,
}: {
    boardId: string;
    projectId: string;
}) {
    const queryClient = useQueryClient();
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);
    const navigate = useNavigate();
    const { isLoading: isBoardTasksLoading, tasks } = useBoardTasks(
        projectId,
        boardId
    );

    const boardTask = tasks.find((item) => item.id === selectedTaskId);
    const lookupMissingOnBoard =
        Boolean(selectedTaskId) && !boardTask && !isBoardTasksLoading;
    const archivedQuery = useArchivedTasks(
        projectId,
        boardId,
        lookupMissingOnBoard
    );
    const archivedTasks = archivedQuery.data ?? [];
    const archivedTask = archivedTasks.find(
        (item) => item.id === selectedTaskId
    );
    const cachedOtherBoardId =
        selectedTaskId && lookupMissingOnBoard && !archivedTask
            ? resolveCachedTaskBoardId(queryClient, projectId, selectedTaskId)
            : undefined;
    const { data: projectTasks = [] } = useProjectTasks(
        projectId,
        lookupMissingOnBoard &&
            archivedQuery.isFetched &&
            !archivedTask &&
            !cachedOtherBoardId,
        { includeArchived: true }
    );
    const { data: mentionProjectTasks = [] } = useProjectTasks(
        projectId,
        Boolean(selectedTaskId)
    );
    const task = boardTask ?? archivedTask;

    useEffect(() => {
        if (!selectedTaskId || boardTask || isBoardTasksLoading) return;
        if (archivedTask) return;

        const targetBoardId =
            cachedOtherBoardId && cachedOtherBoardId !== boardId
                ? cachedOtherBoardId
                : projectTasks.find((item) => item.id === selectedTaskId)
                      ?.boardId;
        if (!targetBoardId || targetBoardId === boardId) return;

        void navigate({
            params: {
                boardId: targetBoardId,
                projectId,
            },
            search: selectedTaskId ? { task: selectedTaskId } : undefined,
            to: "/projects/$projectId/boards/$boardId",
        });
    }, [
        archivedTask,
        boardId,
        boardTask,
        cachedOtherBoardId,
        isBoardTasksLoading,
        navigate,
        projectId,
        projectTasks,
        selectedTaskId,
    ]);

    return {
        archivedTasks,
        projectTasks: mentionProjectTasks,
        selectedTaskId,
        task,
        tasks,
    };
}
