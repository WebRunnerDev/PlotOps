import { useMemo } from "react";

import type { ProjectEpic, Task } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";

import {
    resolveCardEpic,
    subtaskProgressByParentId,
    type TaskCardEpic,
} from "@/features/tasks";
import { groupTasksByColumnId } from "@/widgets/kanban-board/lib/group-tasks-by-column-id";
import { useKeptMapValues } from "@/widgets/kanban-board/model/use-kept-map-values";

/**
 * What the board's cards read: each column's Tasks and, by Task id, its
 * Subtask progress, Epic and Labels. Every drag step that moves a card
 * rebuilds them; values that did not change are kept (`useKeptMapValues`),
 * so the other cards' props, and the memoized cards, stay untouched
 * (TASK-209).
 */
export function useBoardCardMaps({
    displayedTasks,
    doneColumnIds,
    epicsById,
    labelsById,
    tasks,
}: {
    /** The cards on the board, in board order. */
    displayedTasks: readonly Task[];
    doneColumnIds: ReadonlySet<string>;
    epicsById: ReadonlyMap<string, ProjectEpic>;
    labelsById: ReadonlyMap<string, ProjectLabel>;
    /** Every Task of the board, hidden ones too: Subtask progress counts them. */
    tasks: readonly Task[];
}) {
    const tasksByColumnId = useKeptMapValues(
        useMemo(() => groupTasksByColumnId(displayedTasks), [displayedTasks])
    );

    const subtaskProgressByTaskId = useKeptMapValues(
        useMemo(
            () =>
                subtaskProgressByParentId(
                    tasks.map((task) => ({
                        id: task.id,
                        isDone: doneColumnIds.has(task.status),
                        parentId: task.parentId,
                    }))
                ),
            [doneColumnIds, tasks]
        )
    );

    const epicByTaskId = useKeptMapValues(
        useMemo(() => {
            const map = new Map<string, TaskCardEpic>();
            for (const task of displayedTasks) {
                const epic = resolveCardEpic(task, epicsById);
                if (epic) map.set(task.id, epic);
            }
            return map;
        }, [displayedTasks, epicsById])
    );

    const labelsByTaskId = useKeptMapValues(
        useMemo(() => {
            const map = new Map<string, ProjectLabel[]>();
            for (const task of displayedTasks) {
                const resolved =
                    task.labelIds
                        ?.map((id) => labelsById.get(id))
                        .filter(
                            (label): label is ProjectLabel =>
                                label !== undefined
                        ) ?? [];
                map.set(task.id, resolved);
            }
            return map;
        }, [displayedTasks, labelsById])
    );

    return {
        epicByTaskId,
        labelsByTaskId,
        subtaskProgressByTaskId,
        tasksByColumnId,
    };
}
