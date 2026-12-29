/**
 * The values a Task and its Label, Epic and Task Link fields take, shared by
 * the app and the MCP Worker. Each list matches a CHECK in the database: the
 * column is text or a number, so the generated types cannot give it.
 * Task types are a database enum: read them from `database.types.ts`.
 *
 * Lists stand in the order the app's menus show. The MCP tools sort them
 * alphabetically for their schemas.
 */

/** Most urgent first (`tasks_priority_known`). */
export const TASK_PRIORITIES = ["urgent", "high", "medium", "low"] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Fibonacci story points, ADR 0020 (`tasks_estimate_fibonacci_chk`). */
export const TASK_ESTIMATE_VALUES = [1, 2, 3, 5, 8, 13, 21] as const;

export type TaskEstimate = (typeof TASK_ESTIMATE_VALUES)[number];

/** Epic badge colours (`tasks_epic_color_known`). */
export const EPIC_COLORS = [
    "purple",
    "blue",
    "teal",
    "green",
    "yellow",
    "orange",
    "red",
    "pink",
    "gray",
] as const;

export type EpicColor = (typeof EPIC_COLORS)[number];

export function isEpicColor(value: string): value is EpicColor {
    return (EPIC_COLORS as readonly string[]).includes(value);
}

/** Label preset colours (`labels_color_known`). */
export const LABEL_COLORS = [
    "red",
    "orange",
    "amber",
    "green",
    "cyan",
    "blue",
    "purple",
    "pink",
    "gray",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

/** Task Link kinds (`task_links_kind_check`). */
export const TASK_LINK_KINDS = ["blocks", "relates_to"] as const;

export type TaskLinkKind = (typeof TASK_LINK_KINDS)[number];
