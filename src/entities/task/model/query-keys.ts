// Rule: a key's shape belongs to its factory. Code elsewhere builds a key
// through it and matches a cached key through a helper here (`isList`),
// never by spelling the parts out or reading `queryKey[n]` (older code in
// `tasks-realtime-changes.ts` still reads a Board key's id at index 3).
import type { QueryKey } from "@tanstack/react-query";

export const taskKeys = {
    /** A Task's Activity feed. */
    activity: (taskId: string) => [...taskKeys.activityAll(), taskId] as const,
    /** Every Task's Activity feed. */
    activityAll: () => [...taskKeys.all, "activity"] as const,
    all: ["tasks"] as const,
    archived: (projectId: string, boardId: string) =>
        [...taskKeys.archivedAll(projectId), boardId] as const,
    /** Every Board's archived Tasks of a Project. */
    archivedAll: (projectId: string) =>
        [...taskKeys.all, "archived", projectId] as const,
    /** Active (non-archived) Tasks on a Board — not columns or Labels. */
    board: (projectId: string, boardId: string) =>
        [...taskKeys.boardAll(projectId), boardId] as const,
    /** Every Board's active Tasks of a Project. */
    boardAll: (projectId: string) =>
        [...taskKeys.all, "board", projectId] as const,
    /**
     * Whether a Board holds any Task, archived included (Board delete
     * dialog). Beside `board`, not under it: callers read every
     * `[..., "board", projectId]` cache as a `BoardTasksCache`.
     */
    boardHasTasks: (projectId: string, boardId: string) =>
        [...taskKeys.boardHasTasksAll(projectId), boardId] as const,
    /** Every "does this Board hold Tasks" answer of a Project. */
    boardHasTasksAll: (projectId: string) =>
        [...taskKeys.all, "board-has-tasks", projectId] as const,
    /** A Task looked up by its key, archived included (deep link). */
    byKey: (projectId: string, taskKey: string) =>
        [...taskKeys.all, "by-key", projectId, taskKey] as const,
    /** A Task's Comments, page by page. */
    comments: (taskId: string) =>
        [...taskKeys.all, "comments", taskId] as const,
    /** Description and Task Link peers of one Task — the drawer's (#426). */
    details: (projectId: string, taskId: string) =>
        [...taskKeys.detailsAll(projectId), taskId] as const,
    /** Every Task's details of a Project. */
    detailsAll: (projectId: string) =>
        [...taskKeys.all, "details", projectId] as const,
    /** Project Epics with rollup progress (RPC `project_epics`). */
    epics: (projectId: string) =>
        [...taskKeys.all, "epics", projectId] as const,
    /** Whether a cached key is a List query's (`list` or `listAll`). */
    isList: (queryKey: QueryKey) => queryKey[1] === "list",
    /**
     * List pages of a Project for one query (the List page's URL search) on
     * the viewer's day, which "overdue" depends on.
     */
    list: (projectId: string, search: object, today: string) =>
        [...taskKeys.all, "list", projectId, search, today] as const,
    /** Every List query of a Project. */
    listAll: (projectId: string) =>
        [...taskKeys.all, "list", projectId] as const,
    /** Active (non-archived) Tasks across all Boards in a Project.
     * With `includeArchived: true`, the same Project list plus archived Tasks.
     */
    project: (projectId: string, includeArchived = false) =>
        [...taskKeys.projectAll(projectId), includeArchived] as const,
    /** Both Project lists, with and without archived Tasks. */
    projectAll: (projectId: string) =>
        [...taskKeys.all, "project", projectId] as const,
    /** Team Tasks — active non-Epic Tasks across every Project of a Team. */
    team: (teamId: string) => [...taskKeys.teamAll(), teamId] as const,
    /** Every Team Tasks list. */
    teamAll: () => [...taskKeys.all, "team"] as const,
};

/** Local drag/status move mutations — used to gate Realtime task invalidation. */
export function taskMoveMutationKey(projectId: string) {
    return [...taskKeys.all, "move", projectId] as const;
}
