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
        "%s takes its candidates from the Project Tasks list, with no request per Board",
        (file) => {
            const source = readUi(file);

            expect(source).toMatch(/useProjectTasks\(/);
            expect(source).not.toMatch(/useQueries/);
            expect(source).not.toMatch(/fetchBoardTasks/);
            expect(source).not.toMatch(/mergeTaskCatalogs/);
        }
    );
});
