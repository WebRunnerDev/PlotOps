import type { UniqueIdentifier } from "@dnd-kit/core";

import { columnDisplayName } from "@/entities/board-column";
import { resolveBoardDropTargetId } from "@/features/tasks";

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Names for the Board's drag announcements (`dragAnnouncements`): a dragged
 * Task by its key, a dragged column by its status; under the drag, a Task
 * with its status, a column or its task list by the status.
 */
export function boardDragNames({
    columns,
    t,
    tasks,
}: {
    columns: ReadonlyArray<{ id: string; name: string }>;
    t: Translate;
    tasks: ReadonlyArray<{ id: string; key: string; status: string }>;
}) {
    const statusOf = (columnId: string) => {
        const column = columns.find((item) => item.id === columnId);
        return column ? columnDisplayName(column, t) : undefined;
    };
    const taskOf = (id: UniqueIdentifier) =>
        tasks.find((task) => task.id === String(id));

    return {
        nameOf: (id: UniqueIdentifier) => {
            const task = taskOf(id);
            if (task) return task.key;
            const status = statusOf(String(id));
            return status === undefined
                ? undefined
                : t("dnd.statusName", { name: status });
        },
        targetOf: (id: UniqueIdentifier) => {
            const task = taskOf(id);
            if (task) {
                return t("dnd.taskInStatus", {
                    key: task.key,
                    status: statusOf(task.status) ?? task.status,
                });
            }
            const status = statusOf(resolveBoardDropTargetId(String(id)));
            return status === undefined
                ? undefined
                : t("dnd.status", { name: status });
        },
    };
}
