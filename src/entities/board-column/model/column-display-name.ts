import { DEFAULT_BOARD_COLUMNS } from "./default-columns";

const DEFAULT_BY_ID = new Map<string, (typeof DEFAULT_BOARD_COLUMNS)[number]>(
    DEFAULT_BOARD_COLUMNS.map((column) => [column.id, column])
);

/**
 * The name to show for a Board column. A column that still has its default id
 * *and* its exact default English name is shown in the app's language; any
 * other column — a renamed default one included — shows its stored name.
 *
 * Display only: never write it back. Sorting, filtering and name matching use
 * `column.name`; the rename uniqueness check (`isColumnNameTaken`) checks both,
 * so two columns never show the same name.
 */
export function columnDisplayName(
    column: { id: string; name: string },
    t: (key: string) => string
): string {
    const defaultColumn = DEFAULT_BY_ID.get(column.id);
    if (defaultColumn?.name !== column.name) return column.name;
    return t(`board:columns.${defaultColumn.key}`);
}
