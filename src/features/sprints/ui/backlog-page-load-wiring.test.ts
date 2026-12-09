import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin which query feeds
// which `{ hasData, isError }` of `resolveSprintsPageLoad`, and which refetch
// Retry calls for each name. A paused or failed query is not `isLoading`, so
// deciding the load from `isLoading` brings back empty Sprints and an empty
// Backlog while offline.
describe("BacklogPage load wiring", () => {
    const source = readFileSync(path.join(dirname, "backlog-page.tsx"), "utf8");

    it.each([
        [
            "boards",
            /boards: \{\s*hasData: boardsQuery\.data !== undefined,\s*isError: boardsQuery\.isError,?\s*\}/,
        ],
        [
            "columns",
            /columns: \{\s*hasData: columnsApi\.columnsReady,\s*isError: Boolean\(columnsApi\.error\),?\s*\}/,
        ],
        [
            "sprints",
            /sprints: \{\s*hasData: sprintsQuery\.data !== undefined,\s*isError: sprintsQuery\.isError,?\s*\}/,
        ],
        [
            "tasks",
            /tasks: \{\s*hasData: tasksApi\.tasksReady,\s*isError: Boolean\(tasksApi\.error\),?\s*\}/,
        ],
    ])("feeds the %s query's data and error to the load view", (_, wiring) => {
        expect(source).toMatch(wiring);
    });

    it("decides the page from the shared load view", () => {
        expect(source).toMatch(/const load = resolveSprintsPageLoad\(\{/);
        expect(source).toMatch(/useRetryFocus\(load\.kind\)/);
    });

    it("gives the h1 the focus after a successful Retry", () => {
        expect(source).toMatch(
            /const \{ headingReference, markRetryPressed, retryReference \} =\s*useRetryFocus\(load\.kind\)/
        );
        expect(source).toMatch(
            /<h1\s[^>]*ref=\{headingReference\}[^>]*tabIndex=\{-1\}/
        );
    });

    it("never derives a load from isLoading or isPending", () => {
        expect(source).not.toMatch(/isLoading/);
        expect(source).not.toMatch(/isPending: boards/);
        expect(source).not.toMatch(/hasData:[^,\n]*isPending/);
    });

    it("refetches each failed request with its own query", () => {
        expect(source).toMatch(
            /const refetchers = \{\s*boards: boardsQuery\.refetch,\s*columns: columnsApi\.refetch,\s*sprints: sprintsQuery\.refetch,\s*tasks: tasksApi\.refetch,?\s*\}/
        );
        expect(source).toMatch(
            /for \(const name of load\.failed\) \{\s*void refetchers\[name\]\(\);\s*\}/
        );
    });

    it("names the failed request as the Sprints page does, with Retry that keeps focus", () => {
        expect(source).toMatch(
            /t\(sprintsPageLoadFailedMessage\(load\.failed\)\)/
        );
        expect(source).toMatch(/markRetryPressed\(\);/);
        expect(source).toMatch(/ref=\{retryReference\}/);
    });
});
