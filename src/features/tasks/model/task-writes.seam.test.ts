import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const model = path.dirname(fileURLToPath(import.meta.url));
const sourceRoot = path.resolve(model, "../../..");

const modelFiles = readdirSync(model).filter(
    (name) => name.endsWith(".ts") && !/\.test(-helper)?\.ts$/.test(name)
);

describe("Task writes: Activity and Notifications are the database's (ADR 0039)", () => {
    it.each(modelFiles)("%s writes neither", (name) => {
        expect(readFileSync(path.join(model, name), "utf8")).not.toMatch(
            /notify\w*BestEffort|createNotificationsFor|createTaskNotifications|insertTaskActivityEvent|recordTaskActivity|buildTaskActivityChanges/
        );
    });
});

describe("Pages that mount useBoardTasks without reading it", () => {
    it.each([
        [
            "the command palette keeps a Project page's Tasks live and loads a Board ahead",
            "features/command-palette/ui/command-palette.tsx",
            /^ {4}useBoardTasks\(projectId \?\? "", boardId \?\? ""\);$/m,
        ],
        [
            "the create dialog of Team Tasks loads the Board it opens after the create",
            "widgets/team-tasks/ui/team-task-create-dialog.tsx",
            /^ {4}useBoardTasks\(open \? projectId : "", open \? boardId : ""\);$/m,
        ],
    ])("%s", (_title, file, mount) => {
        const source = readFileSync(path.join(sourceRoot, file), "utf8");
        expect(source.replaceAll("\r\n", "\n")).toMatch(mount);
    });
});
