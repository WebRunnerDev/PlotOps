export const boardKeys = {
    all: ["boards"] as const,
    columns: (projectId: string, boardId: string) =>
        [...boardKeys.all, "columns", projectId, boardId] as const,
    list: (projectId: string) => [...boardKeys.all, "list", projectId] as const,
    /**
     * Columns of every Board of a Project, one request. The prefix of the
     * per-Board `columns` keys: its rows are `BoardColumn`s too, so a scan of
     * the prefix (`getQueriesData`) reads them as it reads a Board's.
     */
    projectColumns: (projectId: string) =>
        [...boardKeys.all, "columns", projectId] as const,
};
