import { describe, expect, it } from "vitest";

import { resolveTaskDeepLink } from "./resolve-task-deep-link";

const project = { id: "project-1" };
const match = {
    boardId: "board-2",
    id: "task-1500",
    key: "TASK-1500",
};

describe("resolveTaskDeepLink", () => {
    it("waits while the Projects or the Task lookup load", () => {
        expect(
            resolveTaskDeepLink({
                lookup: { data: undefined, error: null },
                project: undefined,
                projects: { error: null, isLoading: true },
            })
        ).toEqual({ type: "loading" });
        expect(
            resolveTaskDeepLink({
                lookup: { data: undefined, error: null },
                project,
                projects: { error: null, isLoading: false },
            })
        ).toEqual({ type: "loading" });
    });

    it("shows an error with retry when the lookup fails, not an endless spinner (#453 CL-8)", () => {
        expect(
            resolveTaskDeepLink({
                lookup: { data: undefined, error: new Error("offline") },
                project,
                projects: { error: null, isLoading: false },
            })
        ).toEqual({ type: "error" });
        expect(
            resolveTaskDeepLink({
                lookup: { data: undefined, error: null },
                project: undefined,
                projects: { error: new Error("offline"), isLoading: false },
            })
        ).toEqual({ type: "error" });
    });

    it("opens an archived Task like any other (#453 CL-8)", () => {
        const archived = { ...match, archivedAt: "2026-11-01T00:00:00.000Z" };

        expect(
            resolveTaskDeepLink({
                lookup: { data: archived, error: null },
                project,
                projects: { error: null, isLoading: false },
            })
        ).toEqual({ match: archived, projectId: "project-1", type: "open" });
    });

    it("says not found for an unknown Project or a key no Task has", () => {
        expect(
            resolveTaskDeepLink({
                lookup: { data: undefined, error: null },
                project: undefined,
                projects: { error: null, isLoading: false },
            })
        ).toEqual({ reason: "project", type: "not-found" });
        expect(
            resolveTaskDeepLink({
                lookup: { data: null, error: null },
                project,
                projects: { error: null, isLoading: false },
            })
        ).toEqual({ reason: "task", type: "not-found" });
    });
});
