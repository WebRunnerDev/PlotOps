import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin how the List page
// waits for the Saved filter its URL names. While that filter loads or failed
// to load, the page shows the List's default query: an edit to it would write
// the URL without `filter`, so the query bar, the columns menu and Save as
// stay off until the filter is open.
describe("ListPage Saved filter load", () => {
    const source = readFileSync(path.join(dirname, "list-page.tsx"), "utf8");
    // Code only: a comment may name what the code must not do.
    const code = source
        .replaceAll(/\/\*[\s\S]*?\*\//g, "")
        .replaceAll(/(^|[^:])\/\/.*$/gm, "$1");

    it("reads the filters' load from the shared load view", () => {
        expect(code).toMatch(
            /const filtersView = resolveQueryLoadView\(\{\s*filters: saved\.load,?\s*\}\);/
        );
        expect(code).toMatch(/load=\{filtersView\.kind\}/);
    });

    it("builds no load state from the filters' data or error by hand", () => {
        expect(code).not.toMatch(/saved\.filters === undefined/);
        expect(code).not.toMatch(/saved\.load\.(?:isError|hasData)/);
    });

    it("hides the query bar while the filter the URL names is held", () => {
        expect(code).toMatch(
            /\{filterHeld \? \(\s*<ListQueryBarSkeleton \/>\s*\) : \(\s*<ListQueryBar\b/
        );
    });

    it("turns the columns menu off while the filter the URL names is held", () => {
        expect(code).toMatch(/<DropdownMenuTrigger\s+disabled=\{filterHeld\}/);
    });

    it("offers no Save as while the filter the URL names is held", () => {
        const bar = readFileSync(
            path.join(dirname, "saved-filter-bar.tsx"),
            "utf8"
        );
        expect(code).toMatch(/<SavedFilterBar\b[^]*?\bheld=\{filterHeld\}/);
        expect(bar).toMatch(/\{\(!current && !held\) \|\|/);
    });

    it("shows the filters' refetch on the filter-load Retry", () => {
        expect(code).toMatch(
            /void saved\.refetch\(\);\s*\}\}\s*retrying=\{saved\.isFetching\}/
        );
    });
});
