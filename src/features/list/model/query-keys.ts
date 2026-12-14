export const savedFilterKeys = {
    all: ["saved-filters"] as const,
    /** Team filters of a Project and the viewer's personal ones. */
    project: (projectId: string) =>
        [...savedFilterKeys.all, "project", projectId] as const,
};
