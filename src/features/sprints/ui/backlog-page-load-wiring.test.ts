import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin which query feeds
// which `QueryLoad` of `resolveSprintsPageLoad`, and which refetch Retry calls
// for each name. Each load comes from `toQueryLoad` or the hook's own `load`:
// deciding the load from `isLoading` brings back empty Sprints and an empty
// Backlog while offline.
describe("BacklogPage load wiring", () => {
    const source = readFileSync(path.join(dirname, "backlog-page.tsx"), "utf8");
    const header = readFileSync(
        path.join(dirname, "backlog-header.tsx"),
        "utf8"
    );

    it.each([
        ["boards", /\bboards: toQueryLoad\(boardsQuery\),/],
        ["columns", /\bcolumns: columnsApi\.load,/],
        ["sprints", /\bsprints: toQueryLoad\(sprintsQuery\),/],
        ["tasks", /\btasks: tasksApi\.load,/],
    ])("feeds the %s request's load to the load view", (_, wiring) => {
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
        expect(source).toMatch(/headingReference=\{headingReference\}/);
        expect(header).toMatch(
            /<h1\s[^>]*ref=\{headingReference\}[^>]*tabIndex=\{-1\}/
        );
    });

    it("never derives a load from isLoading or isPending", () => {
        // Code only: a comment or another name may mention isLoading.
        const code = source
            .replaceAll(/\/\*[\s\S]*?\*\//g, "")
            .replaceAll(/(^|[^:])\/\/.*$/gm, "$1");
        expect(code).not.toMatch(/\.isLoading\b/);
        expect(code).not.toMatch(/\{[^}]*\bisLoading\b[^}]*\}\s*=/);
        expect(source).not.toMatch(/isPending: boards/);
        expect(source).not.toMatch(/hasData:[^,\n]*isPending/);
    });

    // A status announces its text, not an `aria-label`; `aria-busy` would hold
    // the announcement back.
    it("announces the loading skeleton as Loading in screen-reader text", () => {
        const skeleton =
            /\{load\.kind === "loading" \? \(\s*<div\s([^>]*)>\s*<span className="sr-only">\s*\{t\("common:loading"\)\}\s*<\/span>/.exec(
                source
            );
        expect(skeleton?.[1]).toMatch(/\brole="status"/);
        expect(skeleton?.[1]).not.toMatch(/aria-busy|aria-label/);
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
