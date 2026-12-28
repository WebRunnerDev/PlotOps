import { Constants, type Enums } from "@/shared/api/database.types";

/**
 * Jira-like hierarchy: `epic` (level 1) groups `story` / `task` / `bug` (level 0);
 * Subtasks are any level-0 type with a Parent Task.
 */
export type TaskType = Enums<"task_type">;

/** Level-0 types: Board default, quick-add, Subtasks. */
export type WorkItemTaskType = Exclude<TaskType, "epic">;

/** Where a type stands in menus. A type added to the DB enum fails typecheck here. */
const TASK_TYPE_ORDER: Record<TaskType, number> = {
    bug: 3,
    epic: 0,
    story: 1,
    task: 2,
};

/** Every Task type of the DB enum, hierarchy order (Epic first). */
export const TASK_TYPES: readonly TaskType[] =
    Constants.public.Enums.task_type.toSorted(
        (a, b) => TASK_TYPE_ORDER[a] - TASK_TYPE_ORDER[b]
    );

/**
 * Level-0 types — quick-add, Board default, Subtasks. Epics are created
 * deliberately (Manager+) from the Backlog Epics panel, palette, or drawer.
 */
export const WORK_ITEM_TASK_TYPES: readonly WorkItemTaskType[] =
    TASK_TYPES.filter((type) => type !== "epic");

/** Most urgent first. By hand: `tasks.priority` is text, limited to these by `tasks_priority_known`. */
export const TASK_PRIORITIES = ["urgent", "high", "medium", "low"] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export function isTaskPriority(value: unknown): value is TaskPriority {
    return (TASK_PRIORITIES as readonly unknown[]).includes(value);
}

export function isTaskType(value: unknown): value is TaskType {
    return (TASK_TYPES as readonly unknown[]).includes(value);
}

export function isWorkItemTaskType(value: unknown): value is WorkItemTaskType {
    return (WORK_ITEM_TASK_TYPES as readonly unknown[]).includes(value);
}
