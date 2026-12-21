import { describe, expect, it } from "vitest";

import {
    resolveSprintsPageLoad,
    sprintsPageLoadFailedMessage,
} from "./resolve-sprints-page-load";

const loaded = { hasData: true, isError: false };
const failed = { hasData: false, isError: true };
const waiting = { hasData: false, isError: false };

describe("resolveSprintsPageLoad", () => {
    it.each([
        ["columns", failed, loaded],
        ["tasks", loaded, failed],
    ] as const)(
        "shows a load error naming the failed %s request",
        (failedRequest, columns, tasks) => {
            expect(
                resolveSprintsPageLoad({
                    boardFound: true,
                    boards: loaded,
                    columns,
                    sprints: loaded,
                    tasks,
                })
            ).toEqual({ failed: [failedRequest], kind: "error" });
        }
    );

    it("shows a load error naming the failed Boards request, not Board not found", () => {
        expect(
            resolveSprintsPageLoad({
                boardFound: false,
                boards: failed,
                columns: loaded,
                sprints: loaded,
                tasks: loaded,
            })
        ).toEqual({ failed: ["boards"], kind: "error" });
    });

    it("names every request that failed with the Boards one, so one Retry refetches them all", () => {
        expect(
            resolveSprintsPageLoad({
                boardFound: false,
                boards: failed,
                columns: loaded,
                sprints: waiting,
                tasks: failed,
            })
        ).toEqual({ failed: ["boards", "tasks"], kind: "error" });
    });

    it.each([
        ["columns", failed, loaded, loaded],
        ["Sprints", loaded, failed, loaded],
        ["tasks", loaded, loaded, failed],
    ] as const)(
        "shows Board not found when the loaded Boards lack it, even though the %s request failed",
        (_failedRequest, columns, sprints, tasks) => {
            expect(
                resolveSprintsPageLoad({
                    boardFound: false,
                    boards: loaded,
                    columns,
                    sprints,
                    tasks,
                })
            ).toEqual({ kind: "boardNotFound" });
        }
    );

    // The Flow tab passes only its columns (TASK-318).
    it.each([
        ["loaded", loaded],
        ["failed", failed],
        ["waiting", waiting],
    ] as const)(
        "shows Board not found on the Flow tab when the loaded Boards lack it and its columns request is %s",
        (_state, columns) => {
            expect(
                resolveSprintsPageLoad({
                    boardFound: false,
                    boards: loaded,
                    columns,
                })
            ).toEqual({ kind: "boardNotFound" });
        }
    );

    it("names the Flow tab's failed columns request with the Boards one", () => {
        expect(
            resolveSprintsPageLoad({
                boardFound: false,
                boards: failed,
                columns: failed,
            })
        ).toEqual({ failed: ["boards", "columns"], kind: "error" });
    });

    it.each(["boards", "columns", "sprints", "tasks"] as const)(
        "shows loading while the %s request has neither loaded nor failed (as when paused offline)",
        (waitingRequest) => {
            expect(
                resolveSprintsPageLoad({
                    boardFound: true,
                    boards: loaded,
                    columns: loaded,
                    sprints: loaded,
                    tasks: loaded,
                    [waitingRequest]: waiting,
                })
            ).toEqual({ kind: "loading" });
        }
    );

    it("keeps the page when every refetch fails but earlier data is still there", () => {
        const staleAfterFailedRefetch = { hasData: true, isError: true };
        expect(
            resolveSprintsPageLoad({
                boardFound: true,
                boards: staleAfterFailedRefetch,
                columns: staleAfterFailedRefetch,
                sprints: staleAfterFailedRefetch,
                tasks: staleAfterFailedRefetch,
            })
        ).toEqual({ kind: "ready" });
    });
});

describe("sprintsPageLoadFailedMessage", () => {
    it.each([
        ["Sprints", ["sprints"], "sprints.loadFailed"],
        ["Board columns", ["columns"], "boardLoadFailed"],
        ["Tasks", ["tasks"], "boardLoadFailed"],
        ["Boards", ["boards"], "boardsLoadFailed"],
    ] as const)(
        "says the %s failed as the Backlog does",
        (_request, failed, message) => {
            expect(sprintsPageLoadFailedMessage(failed)).toBe(message);
        }
    );

    it("names the Sprints first, then the Board, then the Boards, like the Backlog", () => {
        expect(
            sprintsPageLoadFailedMessage(["boards", "columns", "sprints"])
        ).toBe("sprints.loadFailed");
        expect(sprintsPageLoadFailedMessage(["boards", "tasks"])).toBe(
            "boardLoadFailed"
        );
    });
});
