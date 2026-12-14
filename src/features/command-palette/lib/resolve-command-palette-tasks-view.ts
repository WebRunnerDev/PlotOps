import {
    type QueryLoad,
    resolveQueryLoadView,
} from "@/shared/lib/query-load-view";

/**
 * What the palette's Tasks group shows for a typed query. Tasks load only once
 * the palette opens (TASK-200), so the first search can run before they
 * arrive: it shows loading, not "no matches", and a failed load says so.
 * Loading and errors follow the shared rule in `@/shared/lib/query-load-view`;
 * `load` comes from `toQueryLoad` of the Project Tasks query.
 */
export function resolveCommandPaletteTasksView(input: {
    load: QueryLoad;
    /** The query has text: Tasks are searched only then. */
    searching: boolean;
    /** The route has a Project whose Tasks the palette searches. */
    showTasks: boolean;
}): "error" | "hits" | "loading" | "none" {
    if (!input.showTasks || !input.searching) return "none";
    const view = resolveQueryLoadView({ tasks: input.load });
    return view.kind === "ready" ? "hits" : view.kind;
}
