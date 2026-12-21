import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../.."
);

/**
 * The body of the page's `if (<condition>) { … }` branch, up to the brace that
 * closes it at the same indent. Empty when the branch is gone.
 */
function branchOf(file: string, condition: string): string {
    const source = read(file);
    const start = source.indexOf(`if (${condition}) {`);
    if (start === -1) return "";
    const indent = source.slice(source.lastIndexOf("\n", start) + 1, start);
    const end = source.indexOf(`\n${indent}}`, start);
    return source.slice(start, end);
}

function read(file: string): string {
    return readFileSync(path.join(root, file), "utf8");
}

// Source seam: vitest runs in node without a DOM. Board not found keeps the
// page's header with the Board switcher, so the user can pick another Board
// instead of a bare Alert with no way on (TASK-318).
describe("Board not found keeps a way to another Board", () => {
    it("the Sprints page draws its header without the tabs", () => {
        const page = read("features/sprints/ui/sprints-page.tsx");
        const branch = branchOf(
            "features/sprints/ui/sprints-page.tsx",
            'load.kind === "boardNotFound"'
        );

        expect(branch).toMatch(/t\("boardNotFound"\)/);
        expect(branch).toMatch(/\{header\}/);
        expect(page).toMatch(
            /\{load\.kind === "boardNotFound" \? null : \(\s*<SprintsPageTabs\b/
        );
    });

    it("the Backlog keeps its one header and shows the Alert under it", () => {
        const page = read("features/sprints/ui/backlog-page.tsx");

        // One header for every state (sprints-atomicity.seam.test.ts), fed
        // the load kind, Board not found included.
        expect(page).toMatch(/loadKind=\{load\.kind\}/);
        expect(page).toMatch(
            /\{load\.kind === "boardNotFound" \? \(\s*<Alert[^>]*>\s*<AlertDescription>\{t\("boardNotFound"\)\}/
        );
        expect(page).not.toMatch(/if \(load\.kind === "boardNotFound"\)/);
    });

    it("the Kanban board draws the Board switcher", () => {
        const branch = branchOf(
            "widgets/kanban-board/ui/board-page.tsx",
            'presence.kind === "board-not-found"'
        );

        expect(branch).toMatch(/t\("boardNotFound"\)/);
        expect(branch).toMatch(/<BoardSwitcher\b/);
    });
});
