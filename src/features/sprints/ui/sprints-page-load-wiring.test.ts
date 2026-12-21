import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin which query feeds
// which `QueryLoad` of `resolveSprintsPageLoad`, and which refetch Retry calls
// for each name. Each load comes from `toQueryLoad` or the hook's own `load`:
// a load built by hand (from `isLoading`, or `tasks.length > 0`) brings back
// "No active sprint" or a page that never stops loading.
describe("SprintsPage load wiring", () => {
    const source = readFileSync(path.join(dirname, "sprints-page.tsx"), "utf8");

    it.each([
        ["boards", /\bboards: toQueryLoad\(boardsQuery\),/],
        ["sprints", /\bsprints: toQueryLoad\(sprintsQuery\),/],
        ["tasks", /\btasks: tasksApi\.load,/],
    ])("feeds the %s request's load to the load view", (_, wiring) => {
        expect(source).toMatch(wiring);
    });

    it("feeds the Board columns to both tabs' load views", () => {
        expect(source).toMatch(
            /resolveSprintsPageLoad\(\{ \.\.\.board, columns: columnsApi\.load \}\)/
        );
        expect(source).toMatch(/\bcolumns: columnsApi\.load,/);
    });

    // Board not found on both tabs: the Flow tab reads the Boards too.
    it("gives both tabs the Boards request and whether it has the Board", () => {
        expect(source).toMatch(
            /const board = \{\s*boardFound: \(boardsQuery\.data \?\? \[\]\)\.some\(/
        );
        expect(source.match(/\.\.\.board,/g)).toHaveLength(2);
        expect(source).not.toMatch(/resolveQueryLoadView\(/);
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
