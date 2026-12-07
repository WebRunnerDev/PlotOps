/** What the drawer's Description and Task Links show for the Task's details. */
export type TaskDetailsState = "error" | "loading" | "ready";

/**
 * The details query (#426) as the drawer shows it: details once loaded stay
 * shown even if a later refetch fails; with none yet, a failed load is an
 * error until its retry runs.
 */
export function resolveTaskDetailsState(query: {
    data: unknown;
    isError: boolean;
    isFetching: boolean;
}): TaskDetailsState {
    if (query.data !== undefined) return "ready";
    if (query.isError && !query.isFetching) return "error";
    return "loading";
}
