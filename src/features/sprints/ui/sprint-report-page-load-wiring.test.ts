import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin which query feeds
// which `QueryLoad` of `resolveSprintReportView`, and how the report hands
// focus on after Retry (the rule itself is `resolveRetryFocusStep` in
// `@/shared/lib/use-retry-focus`).
describe("SprintReportPage load wiring", () => {
    const source = readFileSync(
        path.join(dirname, "sprint-report-page.tsx"),
        "utf8"
    );

    it.each([
        ["columns", /\bcolumns: columnsApi\.load,/],
        ["sprints", /\bsprints: toQueryLoad\(sprintsQuery\),/],
        ["tasks", /\btasks: tasksApi\.load,/],
    ])("feeds the %s request's load to the report view", (_, wiring) => {
        expect(source).toMatch(wiring);
    });

    it("refetches each failed request with its own query", () => {
        expect(source).toMatch(
            /const refetchers = \{\s*columns: columnsApi\.refetch,\s*sprints: sprintsQuery\.refetch,\s*tasks: tasksApi\.refetch,?\s*\}/
        );
    });

    it("gives the report's heading the focus after a successful Retry", () => {
        expect(source).toMatch(
            /const \{ headingReference, markRetryPressed, retryReference \} =\s*useRetryFocus\(view\.kind\)/
        );
        expect(source).toMatch(/headingReference=\{headingReference\}/);
    });

    it("gives Retry back the focus when the report fails again", () => {
        expect(source).toMatch(/markRetryPressed\(\);/);
        expect(source).toMatch(/ref=\{retryReference\}/);
    });
});
