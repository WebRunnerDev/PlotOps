import { DEFAULT_BOARD_COLUMNS } from "@/entities/board-column";

import type { BoardColumn, BoardDefaultTaskType } from "./types";

/**
 * Default statuses — each is a kanban column. Names are editable on the board;
 * the UI shows them through `columnDisplayName`.
 */
export const DEFAULT_KANBAN_COLUMNS: BoardColumn[] = DEFAULT_BOARD_COLUMNS.map(
    ({ id, name }) => ({ id, isDone: id === "done", name })
);

export const KANBAN_COLUMNS = DEFAULT_KANBAN_COLUMNS;

/** Options for boards.default_task_type — level-0 types only (never Epic). */
export const BOARD_DEFAULT_TASK_TYPES: BoardDefaultTaskType[] = [
    "story",
    "task",
    "bug",
];
