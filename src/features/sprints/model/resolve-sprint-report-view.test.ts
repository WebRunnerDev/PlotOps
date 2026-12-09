import { describe, expect, it } from "vitest";

import { resolveSprintReportView } from "./resolve-sprint-report-view";

const loaded = { hasData: true, isError: false };
const failed = { hasData: false, isError: true };
const loading = { hasData: false, isError: false };
const sprint = { id: "sprint-1" };

describe("resolveSprintReportView", () => {
    it("shows a load error, not Sprint not found, when the Sprints request fails", () => {
        expect(
            resolveSprintReportView({
                columns: loaded,
                sprint: undefined,
                sprints: failed,
                tasks: loaded,
            })
        ).toEqual({ failed: ["sprints"], kind: "error" });
    });

    it("names every request that failed with the Sprints one, so one Retry refetches them all", () => {
        expect(
            resolveSprintReportView({
                columns: loading,
                sprint: undefined,
                sprints: failed,
                tasks: failed,
            })
        ).toEqual({ failed: ["sprints", "tasks"], kind: "error" });
    });

    it.each([
        ["Board columns", failed, loaded],
        ["Tasks", loaded, failed],
    ] as const)(
        "shows Sprint not found when the loaded Sprints lack it, even though the %s request failed",
        (_failedRequest, columns, tasks) => {
            expect(
                resolveSprintReportView({
                    columns,
                    sprint: undefined,
                    sprints: loaded,
                    tasks,
                })
            ).toEqual({ kind: "notFound" });
        }
    );

    it("shows a load error naming the failed Board columns and Tasks requests", () => {
        expect(
            resolveSprintReportView({
                columns: failed,
                sprint,
                sprints: loaded,
                tasks: failed,
            })
        ).toEqual({ failed: ["columns", "tasks"], kind: "error" });
    });

    it("keeps the report when a refetch fails but earlier data is still there", () => {
        const staleAfterFailedRefetch = {
            hasData: true,
            isError: true,
        };
        expect(
            resolveSprintReportView({
                columns: staleAfterFailedRefetch,
                sprint,
                sprints: staleAfterFailedRefetch,
                tasks: staleAfterFailedRefetch,
            })
        ).toEqual({ kind: "ready", sprint });
    });

    it("shows loading, not Sprint not found, while the Sprints have neither loaded nor failed (as when paused offline)", () => {
        expect(
            resolveSprintReportView({
                columns: loaded,
                sprint: undefined,
                sprints: loading,
                tasks: loaded,
            })
        ).toEqual({ kind: "loading" });
    });

    it.each([
        ["Board columns", loading, loaded],
        ["Tasks", loaded, loading],
    ] as const)(
        "shows loading while the %s are still loading",
        (_stillLoading, columns, tasks) => {
            expect(
                resolveSprintReportView({
                    columns,
                    sprint,
                    sprints: loaded,
                    tasks,
                })
            ).toEqual({ kind: "loading" });
        }
    );
});
