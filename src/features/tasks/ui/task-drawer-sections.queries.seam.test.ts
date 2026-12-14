import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readUi(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

// Opening a Task fired one Tasks request per Board from each section,
// duplicating the Project Tasks list the drawer already loads (TASK-200).
describe("Task drawer sections request seam", () => {
    it.each(["task-links-section.tsx", "task-subtasks-section.tsx"])(
        "%s reads the Project Tasks list and makes no Tasks request per Board",
        (file) => {
            const source = readUi(file);

            expect(source).toMatch(/useProjectTasks\(/);
            expect(source).not.toMatch(/useQueries/);
            expect(source).not.toMatch(/fetchBoardTasks/);
            expect(source).not.toMatch(/mergeTaskCatalogs/);
        }
    );
});

// With the Project Tasks list as the only source of candidates, a picker shown
// before it loaded (or after it failed) said "No matching Tasks." (TASK-200).
describe("Task drawer pickers load seam", () => {
    it.each([
        ["task-links-section.tsx", 1],
        ["task-subtasks-section.tsx", 2],
    ])(
        "%s: %i Task picker(s), each behind the load of the Project Tasks query",
        (file, pickers) => {
            const source = readUi(file);

            expect(source.match(/<TaskSearchPicker\b/g)).toHaveLength(pickers);
            expect(source.match(/<TaskCandidatesLoad\b/g)).toHaveLength(
                pickers
            );
            expect(source).toMatch(/toQueryLoad\(projectTasksQuery\)/);
        }
    );

    it("shows loading, or the error with Retry, from the shared load view", () => {
        const source = readUi("task-candidates-load.tsx");

        expect(source).toMatch(/resolveQueryLoadView/);
        expect(source).toMatch(/taskCandidates\.loading/);
        expect(source).toMatch(/taskCandidates\.loadFailed/);
        expect(source).toMatch(/taskCandidates\.retry/);
    });
});
