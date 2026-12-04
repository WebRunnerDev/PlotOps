import type { TaskKeyMatch } from "@/entities/task";

export type TaskDeepLinkInput = {
    /** The Task lookup by key: `undefined` until it answers, `null` = none. */
    lookup: { data: null | TaskKeyMatch | undefined; error: unknown };
    /** The Project the link names, once Projects have loaded. */
    project: undefined | { id: string };
    projects: { error: unknown; isLoading: boolean };
};

export type TaskDeepLinkState =
    | { match: TaskKeyMatch; projectId: string; type: "open" }
    | { reason: "project" | "task"; type: "not-found" }
    | { type: "error" }
    | { type: "loading" };

/**
 * What `/projects/$projectId/tasks/$taskKey` shows. A failed load is an
 * error to retry, never an endless spinner; an archived Task opens like any
 * other (#453 CL-8).
 */
export function resolveTaskDeepLink({
    lookup,
    project,
    projects,
}: TaskDeepLinkInput): TaskDeepLinkState {
    if (!project) {
        if (projects.isLoading) return { type: "loading" };
        if (projects.error) return { type: "error" };
        return { reason: "project", type: "not-found" };
    }
    if (lookup.error) return { type: "error" };
    if (lookup.data === undefined) return { type: "loading" };
    if (lookup.data === null) return { reason: "task", type: "not-found" };
    return { match: lookup.data, projectId: project.id, type: "open" };
}
