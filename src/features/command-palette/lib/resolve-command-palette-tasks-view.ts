/**
 * What the palette's Tasks group shows for a typed query. Tasks load only once
 * the palette opens (TASK-200), so the first search can run before they
 * arrive: it shows loading, not "no matches", and a failed load says so.
 */
export type CommandPaletteTasksView = "error" | "hits" | "loading" | "none";

export function resolveCommandPaletteTasksView(input: {
    /** Project Tasks have loaded at least once. */
    hasData: boolean;
    isError: boolean;
    /** The query has text: Tasks are searched only then. */
    searching: boolean;
    /** The route has a Project whose Tasks the palette searches. */
    showTasks: boolean;
}): CommandPaletteTasksView {
    if (!input.showTasks || !input.searching) return "none";
    if (input.hasData) return "hits";
    return input.isError ? "error" : "loading";
}
