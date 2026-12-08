import { columnDisplayName } from "./column-display-name";

type NamedColumn = { id: string; name: string };

/**
 * The name to save when a column's inline rename is committed, or undefined
 * to save nothing. The editor starts from the shown name, so leaving it as it
 * was (or typing the stored name back) keeps the stored name: a default
 * column stays translated instead of being saved under its translated name.
 */
export function columnRenameTarget(
    draft: string,
    column: NamedColumn,
    t: (key: string) => string
): string | undefined {
    const trimmed = draft.trim();
    if (!trimmed) return undefined;
    if (trimmed === columnDisplayName(column, t) || trimmed === column.name) {
        return undefined;
    }
    return trimmed;
}

/**
 * Whether `name` (trimmed, any case) is already used by another column, as
 * its stored name or as the name the Board shows for it. A default column
 * shows a translated name, so «Готово» is taken in RU while the `done`
 * column keeps its default "Done".
 */
export function isColumnNameTaken(
    name: string,
    columnId: string,
    columns: readonly NamedColumn[],
    t: (key: string) => string
): boolean {
    const wanted = name.trim().toLowerCase();
    return columns.some(
        (column) =>
            column.id !== columnId &&
            (column.name.trim().toLowerCase() === wanted ||
                columnDisplayName(column, t).trim().toLowerCase() === wanted)
    );
}
