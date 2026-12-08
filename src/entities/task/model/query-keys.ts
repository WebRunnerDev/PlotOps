export const taskKeys = {
    all: ["tasks"] as const,
    archived: (projectId: string, boardId: string) =>
        [...taskKeys.all, "archived", projectId, boardId] as const,
    /** Active (non-archived) Tasks on a Board — not columns or Labels. */
    board: (projectId: string, boardId: string) =>
        [...taskKeys.all, "board", projectId, boardId] as const,
    /**
     * Whether a Board holds any Task, archived included (Board delete
     * dialog). Beside `board`, not under it: callers read every
     * `[..., "board", projectId]` cache as a `BoardTasksCache`.
     */
    boardHasTasks: (projectId: string, boardId: string) =>
        [...taskKeys.all, "board-has-tasks", projectId, boardId] as const,
    /** A Task looked up by its key, archived included (deep link). */
    byKey: (projectId: string, taskKey: string) =>
        [...taskKeys.all, "by-key", projectId, taskKey] as const,
    /** Description and Task Link peers of one Task — the drawer's (#426). */
    details: (projectId: string, taskId: string) =>
        [...taskKeys.all, "details", projectId, taskId] as const,
    /** Project Epics with rollup progress (RPC `project_epics`). */
    epics: (projectId: string) =>
        [...taskKeys.all, "epics", projectId] as const,
    /** Active (non-archived) Tasks across all Boards in a Project.
     * With `includeArchived: true`, the same Project list plus archived Tasks.
     */
    project: (projectId: string, includeArchived = false) =>
        [...taskKeys.all, "project", projectId, includeArchived] as const,
    /** Team Tasks — active non-Epic Tasks across every Project of a Team. */
    team: (teamId: string) => [...taskKeys.all, "team", teamId] as const,
};

/** Local drag/status move mutations — used to gate Realtime task invalidation. */
export function taskMoveMutationKey(projectId: string) {
    return [...taskKeys.all, "move", projectId] as const;
}
