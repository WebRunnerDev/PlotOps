import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../.."
);

function read(file: string): string {
    return readFileSync(path.join(source, file), "utf8");
}

// Source seam: vitest runs these files in node without a DOM. Each user of
// `useColumnsByBoardId` reads its `load`, so columns still loading or failed
// are that, not "no columns" (TASK-322). The rules are tested in
// `tasks/lib/column-status.test.ts` and `board-completed-visibility.test.ts`,
// the hook's `load` in `use-columns-by-board-id.hook.test.ts`.
describe("users of the columns load", () => {
    // The columns map is keyed by the Boards: without them it is empty too.
    it("the Task picker hides Done Tasks only once the Boards and the columns loaded", () => {
        const picker = read("features/tasks/ui/task-search-picker.tsx");

        expect(picker).toMatch(
            /const boardsQuery = useProjectBoards\(projectId\);/
        );
        expect(picker).toMatch(
            /const columnsLoad = resolveQueryLoadView\(\{\s*boards: toQueryLoad\(boardsQuery\),\s*columns: columnsApi\.load,\s*\}\)\.kind;/
        );
        expect(picker).toMatch(
            /resolveHideCompletedTasks\(filterTasks\(items, filters\), \{\s*columnsLoad,/
        );
        expect(picker).not.toMatch(/hideCompletedBoardTasks\(/);
    });

    it("the Task picker says it is loading, or failed with Retry, in place of the list", () => {
        const picker = read("features/tasks/ui/task-search-picker.tsx");

        expect(picker).toMatch(
            /view\.kind === "loading" \? t\("common:loading"\)/
        );
        expect(picker).toMatch(
            /view\.kind === "error" \? \([\s\S]*?t\("columns\.loadFailed"\)[\s\S]*?void columnsApi\.refetch\(\);/
        );
    });

    it.each([
        ["Task picker", "features/tasks/ui/task-search-picker.tsx", "item"],
        [
            "Epic members",
            "features/tasks/ui/task-epic-members-section.tsx",
            "member",
        ],
    ])("the %s show a status by the columns load", (_, file, task) => {
        const source = read(file);

        expect(source).toMatch(
            new RegExp(
                String.raw`resolveColumnStatus\(\s*columnsByBoardId,\s*columnsLoad,\s*${task}\s*\)`
            )
        );
        expect(source).toMatch(/<ColumnStatusLabel\b/);
    });

    it.each([
        ["Task links", "features/tasks/ui/task-links-section.tsx"],
        ["Epic members", "features/tasks/ui/task-epic-members-section.tsx"],
    ])(
        "the %s wait for the Boards and the columns before naming a status",
        (_, file) => {
            expect(read(file)).toMatch(
                /const columnsLoad = resolveQueryLoadView\(\{\s*boards: toQueryLoad\(boardsQuery\),\s*columns: columnsApi\.load,\s*\}\)\.kind;/
            );
        }
    );

    it("the Task links give every group the columns load", () => {
        const section = read("features/tasks/ui/task-links-section.tsx");

        expect(section.match(/<LinkGroup\b/g)).toHaveLength(3);
        expect(section.match(/columnsLoad=\{columnsLoad\}/g)).toHaveLength(3);
    });

    it("a blocker's tone comes from its column status, unknown while it loads", () => {
        const group = read("features/tasks/ui/task-link-group.tsx");

        expect(group).toMatch(
            /resolveColumnStatus\(columnsByBoardId, columnsLoad, \{/
        );
        expect(group).toMatch(/blockerState\(status\)/);
        expect(group).toMatch(/blockerGroupTone\(/);
        expect(group).toMatch(/unknown: "unknownBlocker"/);
    });

    it("the List counts the columns in its load and refetches them on Retry", () => {
        const options = read("widgets/list-page/model/use-list-options.ts");

        expect(options).toMatch(
            /const load = resolveQueryLoadView\(\{\s*boards: toQueryLoad\(boardsQuery\),\s*columns: columnsApi\.load,/
        );
        expect(options).toMatch(
            /if \(columnsFailed\) void refetchColumns\(\);/
        );
    });
});
