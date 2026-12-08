/**
 * The four columns SQL gives every new Board (`handle_new_project_board()`,
 * `create_board_with_columns()`), with the English names it stores and their
 * keys under `board:columns`. `DEFAULT_KANBAN_COLUMNS` in `features/boards`
 * is built from this list.
 */
export const DEFAULT_BOARD_COLUMNS = [
    { id: "todo", key: "todo", name: "To Do" },
    { id: "in_progress", key: "inProgress", name: "In Progress" },
    { id: "in_review", key: "inReview", name: "In Review" },
    { id: "done", key: "done", name: "Done" },
] as const;

const DEFAULT_BY_ID = new Map<string, (typeof DEFAULT_BOARD_COLUMNS)[number]>(
    DEFAULT_BOARD_COLUMNS.map((column) => [column.id, column])
);

/**
 * The name to show for a Board column. A column that still has its default id
 * *and* its exact default English name is shown in the app's language; any
 * other column — a renamed default one included — shows its stored name.
 *
 * Display only: never compare the result with stored names, and never write it
 * back. Sorting, filtering, name matching and rename checks use `column.name`.
 */
export function columnDisplayName(
    column: { id: string; name: string },
    t: (key: string) => string
): string {
    const defaultColumn = DEFAULT_BY_ID.get(column.id);
    if (defaultColumn?.name !== column.name) return column.name;
    return t(`board:columns.${defaultColumn.key}`);
}
