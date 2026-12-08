import { columnDisplayName } from "./column-display-name";

/**
 * A column as a change saw it (`task_status_reference`: `{ id, name }` in
 * Activity and notification metadata), shown as it would be now. Undefined
 * when the value carries no name.
 */
export function statusReferenceLabel(
    value: unknown,
    t: (key: string) => string
): string | undefined {
    if (!value || typeof value !== "object") return undefined;
    const { id, name } = value as { id?: unknown; name?: unknown };
    if (typeof name !== "string" || !name) return undefined;
    return columnDisplayName({ id: typeof id === "string" ? id : "", name }, t);
}
