import { DEFAULT_BOARD_COLUMNS } from "@/entities/board-column";

import type { BoardColumn } from "./types";

/**
 * Default statuses — each is a kanban column. Names are editable on the board;
 * the UI shows them through `columnDisplayName`.
 */
export const DEFAULT_KANBAN_COLUMNS: BoardColumn[] = DEFAULT_BOARD_COLUMNS.map(
    ({ id, isDone, name }) => ({ id, isDone, name })
);
