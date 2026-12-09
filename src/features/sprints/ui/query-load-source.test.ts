import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function read(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

// Source seam: a `QueryLoad` comes from `toQueryLoad` or a hook's own `load`
// (`@/shared/lib/query-load-view`), never from `{ hasData, isError }` written
// on the page, where `hasData: tasks.length > 0` would keep an empty Board
// loading for good.
describe("Sprint pages' query loads", () => {
    it.each([
        "backlog-page.tsx",
        "board-sprint-controls.tsx",
        "sprint-report-page.tsx",
        "sprints-page.tsx",
    ])("%s builds no QueryLoad by hand", (name) => {
        expect(read(name)).not.toMatch(/\bhasData:/);
    });

    // The hooks' own `load`, which the pages use, is the hook's query as
    // `toQueryLoad` reads it.
    it.each([
        ["../../boards/model/use-board-columns.ts", "columnsQuery"],
        ["../../tasks/model/use-board-tasks.ts", "tasksQuery"],
    ])("%s returns its load from toQueryLoad(%s)", (name, query) => {
        const source = read(name);
        expect(source).toMatch(new RegExp(String.raw`toQueryLoad\(${query}\)`));
        expect(source).not.toMatch(/\bhasData:/);
    });

    it("blocks the Board's Sprint controls only on Sprints that failed with no data", () => {
        expect(read("board-sprint-controls.tsx")).toMatch(
            /isBlockingQueryFailure\(toQueryLoad\(sprintsQuery\)\)/
        );
    });
});
