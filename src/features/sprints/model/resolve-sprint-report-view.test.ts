import { describe, expect, it } from "vitest";

import { resolveSprintReportView } from "./resolve-sprint-report-view";

const loaded = { hasData: true, isError: false };
const failed = { hasData: false, isError: true };
const loading = { hasData: false, isError: false };

describe("resolveSprintReportView", () => {
    it("shows a load error, not Sprint not found, when the Sprints request fails", () => {
        expect(
            resolveSprintReportView({
                columns: loaded,
                sprintFound: false,
                sprints: failed,
                tasks: loaded,
            })
        ).toEqual({ failed: ["sprints"], kind: "error" });
    });

    it("shows Sprint not found only when the loaded Sprints lack it, whatever else failed", () => {
        expect(
            resolveSprintReportView({
                columns: failed,
                sprintFound: false,
                sprints: loaded,
                tasks: loaded,
            })
        ).toEqual({ kind: "notFound" });
    });

    it("shows a load error naming the failed Board columns and Tasks requests", () => {
        expect(
            resolveSprintReportView({
                columns: failed,
                sprintFound: true,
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
                sprintFound: true,
                sprints: staleAfterFailedRefetch,
                tasks: staleAfterFailedRefetch,
            })
        ).toEqual({ kind: "ready" });
    });

    it("shows loading, not Sprint not found, while the Sprints have neither loaded nor failed (as when paused offline)", () => {
        expect(
            resolveSprintReportView({
                columns: loaded,
                sprintFound: false,
                sprints: loading,
                tasks: loaded,
            })
        ).toEqual({ kind: "loading" });
    });

    it("shows loading while the Board columns or Tasks are still loading", () => {
        expect(
            resolveSprintReportView({
                columns: loaded,
                sprintFound: true,
                sprints: loaded,
                tasks: loading,
            })
        ).toEqual({ kind: "loading" });
    });
});
