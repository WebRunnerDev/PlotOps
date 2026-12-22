import type { EpicColor, ProjectEpic, TaskType } from "@/entities/task";

import { effectiveEpicId } from "./epic-rules";

/** Epic chip data for a card / row — the Task's own Epic or its Parent's. */
export type TaskCardEpic = {
    color?: EpicColor;
    key: string;
    title: string;
};

/**
 * Epics the Board's Epic filter offers: open ones, and a done one only while
 * a Task on the Board (in the current Sprint scope) still belongs to it, so a
 * finished Epic can be followed until its Sprint ends. A picked Epic stays so
 * the filter can be cleared. Archived Epics never show.
 */
export function epicsForBoardFilter({
    epics,
    selectedIds,
    tasks,
}: {
    epics: readonly ProjectEpic[];
    selectedIds: readonly string[];
    tasks: readonly { epicId?: string; parentEpicId?: string }[];
}): ProjectEpic[] {
    const onBoard = new Set(tasks.map((task) => effectiveEpicId(task)));
    return epics.filter(
        (epic) =>
            epic.archivedAt === undefined &&
            (!epic.isDone ||
                onBoard.has(epic.id) ||
                selectedIds.includes(epic.id))
    );
}

/** Epic chip for a card / row: the Task's own Epic, or its Parent's. */
export function resolveCardEpic(
    task: { epicId?: string; parentEpicId?: string },
    epicsById: ReadonlyMap<string, ProjectEpic>
): TaskCardEpic | undefined {
    const epicId = effectiveEpicId(task);
    if (!epicId) return undefined;
    const epic = epicsById.get(epicId);
    if (!epic) return undefined;
    return { color: epic.color, key: epic.key, title: epic.title };
}

/**
 * Epics are planning containers, not cards: Kanban columns and Backlog
 * Sprint/Backlog lists never show them (Backlog lists them in the Epics panel).
 */
export function withoutEpics<T extends { type: TaskType }>(
    tasks: readonly T[]
): T[] {
    return tasks.filter((task) => task.type !== "epic");
}
