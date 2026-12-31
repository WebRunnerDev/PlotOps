/**
 * The four columns SQL gives every new Board (`handle_new_project_board()`,
 * `create_board_with_columns()`), with the English names it stores, their
 * keys under `board:columns` and the column SQL marks as Done. Keep in step
 * with SQL's `('done', …, 'Done', 3, true)` rows. `DEFAULT_KANBAN_COLUMNS` in
 * `features/boards` is built from this list.
 *
 * SQL's `notification_column_search_text()` holds the ids, these names and
 * their Russian translations too, so that the Notification search finds a
 * column by the name on screen. Changing a name here or a translation under
 * `board:columns` in `ru.json` needs a migration that changes that function.
 */
export const DEFAULT_BOARD_COLUMNS = [
    { id: "todo", isDone: false, key: "todo", name: "To Do" },
    {
        id: "in_progress",
        isDone: false,
        key: "inProgress",
        name: "In Progress",
    },
    { id: "in_review", isDone: false, key: "inReview", name: "In Review" },
    { id: "done", isDone: true, key: "done", name: "Done" },
] as const;
