import type { ListCondition } from "@/features/list";

/**
 * The «Not Done» condition that empties the List when an `is` column
 * condition ticks only Done columns: every column of each ticked name, on
 * every Board, is Done, so no Task can match both. The empty state names the
 * clash and offers to remove that condition; the picker still writes what
 * Add condition writes. `undefined` when there is no such clash.
 */
export function doneColumnConflict(
    conditions: readonly ListCondition[],
    columns: ReadonlyArray<{ isDone: boolean; name: string }>
): number | undefined {
    const notDone = conditions.findIndex(
        (condition) => condition.field === "done" && condition.op === "isNot"
    );
    if (notDone === -1) return undefined;
    const isDoneName = (value: string) => {
        const name = normalize(value);
        const named = columns.filter(
            (column) => normalize(column.name) === name
        );
        return named.length > 0 && named.every((column) => column.isDone);
    };
    const clash = conditions.some(
        (condition) =>
            condition.field === "column" &&
            condition.op === "is" &&
            (condition.values ?? []).length > 0 &&
            (condition.values ?? []).every((value) => isDoneName(value))
    );
    return clash ? notDone : undefined;
}

function normalize(name: string): string {
    return name.trim().toLowerCase();
}
