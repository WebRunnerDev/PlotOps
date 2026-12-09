import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin which query feeds
// which `{ hasData, isError }` of `resolveSprintsPageLoad`, and which refetch
// Retry calls for each name. A paused or failed query is not `isLoading`, so
// mapping `hasData` from `isLoading` brings back "No active sprint".
describe("SprintsPage load wiring", () => {
    const source = readFileSync(path.join(dirname, "sprints-page.tsx"), "utf8");

    it.each([
        [
            "boards",
            /boards: \{\s*hasData: boardsQuery\.data !== undefined,\s*isError: boardsQuery\.isError,?\s*\}/,
        ],
        [
            "columns",
            /const columnsLoad = \{\s*hasData: columnsApi\.columnsReady,\s*isError: Boolean\(columnsApi\.error\),?\s*\}/,
        ],
        [
            "sprints",
            /sprints: \{\s*hasData: sprintsData !== undefined,\s*isError: sprintsQuery\.isError,?\s*\}/,
        ],
        [
            "tasks",
            /tasks: \{\s*hasData: tasksApi\.tasksReady,\s*isError: Boolean\(tasksApi\.error\),?\s*\}/,
        ],
    ])("feeds the %s query's data and error to the load view", (_, wiring) => {
        expect(source).toMatch(wiring);
    });

    it("feeds the Board columns to both tabs' load views", () => {
        expect(source).toMatch(
            /resolveQueryLoadView\(\{ columns: columnsLoad \}\)/
        );
        expect(source).toMatch(/\bcolumns: columnsLoad,/);
    });

    it("never derives a load from isLoading", () => {
        expect(source).not.toMatch(/hasData:[^,\n]*isLoading/);
        expect(source).not.toMatch(/isError:[^,\n]*isLoading/);
    });

    it("gives the page's heading the focus after a successful Retry", () => {
        expect(source).toMatch(
            /const \{ headingReference, markRetryPressed, retryReference \} =\s*useRetryFocus\(load\.kind\)/
        );
        expect(source).toMatch(/headingReference=\{headingReference\}/);
    });

    it("lets the header's h1 take focus from Retry", () => {
        expect(source).toMatch(
            /<h1\s[^>]*ref=\{headingReference\}[^>]*tabIndex=\{-1\}/
        );
    });

    it("refetches each failed request with its own query", () => {
        expect(source).toMatch(
            /const refetchers = \{\s*boards: boardsQuery\.refetch,\s*columns: columnsApi\.refetch,\s*sprints: sprintsQuery\.refetch,\s*tasks: tasksApi\.refetch,?\s*\}/
        );
    });
});
