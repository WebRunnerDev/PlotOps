import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, "../../../..");

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

describe("useBoardTasks Parent Task Done/archive/delete gates", () => {
    it("toasts Done refusal before persistTaskMoves", () => {
        const source = read("src/features/tasks/model/use-board-tasks.ts");
        const domain = read("src/features/tasks/lib/task-structure.ts");

        expect(source).toMatch(/taskDoneRefusal/);
        expect(source).toMatch(/toastTaskDoneRefusal/);
        expect(source).toMatch(/PARENT_GATE_TOAST_KEY/);
        expect(source).toMatch(
            /const moveTasksToColumn = \([\s\S]*taskDoneRefusal[\s\S]*toastTaskDoneRefusal[\s\S]*return;[\s\S]*applyMoveResult\(result, persist\)/
        );
        expect(source).toMatch(/dragDoneRefusalToasted/);
        // Empty-gesture commit (Done refusal never staged a preview) must
        // still clear the per-gesture toast latch for the next drag.
        const commit = source.indexOf("commitTaskDragGesture: () => {");
        const unlock = source.indexOf(
            "dragDoneRefusalToasted.current = false;",
            commit
        );
        const drop = source.indexOf("commitDragGesture();", unlock);
        expect(commit, "commitTaskDragGesture").toBeGreaterThan(-1);
        expect(unlock, "toast latch cleared").toBeGreaterThan(commit);
        expect(drop, "drop after the latch is cleared").toBeGreaterThan(unlock);
        expect(source).toMatch(/persistTaskMoves/);
        expect(domain).toMatch(/subtasks\.doneRefused/);
        expect(domain).toMatch(/taskLinks\.blockedDoneRefused/);
    });

    it("refuses archive and delete before the provider request", () => {
        const source = read("src/features/tasks/model/use-board-tasks.ts");

        expect(source).toMatch(
            /const archiveTasks = async[\s\S]*concurrentIds[\s\S]*assertParentArchiveLegal[\s\S]*archiveTaskMutation\.mutateAsync/
        );
    });

    it("bulk delete goes on past a failed Task, Subtasks first (#453)", () => {
        const source = read("src/features/tasks/model/use-board-tasks.ts");
        const start = source.indexOf("const deleteTasks = async");
        const end = source.indexOf("const restoreTasks", start);
        expect(start, "deleteTasks").toBeGreaterThan(-1);
        const body = source.slice(start, end);

        const gate = body.indexOf("parentDeleteRefusalError(");
        const hide = body.indexOf("hideTaskForDelete(");
        const run = body.indexOf("runEachSettledChildrenFirst(");
        const write = body.indexOf("deleteTaskMutation.mutateAsync(", run);
        expect(gate, "refused before any request").toBeGreaterThan(-1);
        expect(hide, "a refused Task is not hidden").toBeGreaterThan(gate);
        expect(run, "settled, Subtasks first").toBeGreaterThan(hide);
        // A refused Parent Task fails on its own; the rest go on.
        expect(body.indexOf("assertParentDeleteLegal(")).toBe(-1);
        expect(body.indexOf("refuse:", run)).toBeGreaterThan(run);
        expect(write, "each delete inside the settled run").toBeGreaterThan(
            run
        );
        // A Parent Task skipped because its Subtask failed comes back too.
        expect(body.indexOf("of skipped)", run)).toBeGreaterThan(run);
        expect(body.indexOf("for (const [index, taskId] of")).toBe(-1);
    });

    it("board locales include Parent Task gate toasts in en and ru", () => {
        const en = read("src/app/locales/board/en.json");
        const ru = read("src/app/locales/board/ru.json");

        for (const source of [en, ru]) {
            expect(source).toMatch(/"doneRefused"/);
            expect(source).toMatch(/"archiveRefused"/);
            expect(source).toMatch(/"deleteRefused"/);
        }

        expect(en).toMatch(
            "A Parent Task cannot enter Done while Subtasks are not Done"
        );
        expect(en).toMatch(
            "A Parent Task cannot be archived while Subtasks are still active"
        );
        expect(en).toMatch(
            "A Parent Task cannot be deleted while Subtasks exist"
        );
        expect(en).toMatch(
            "A Task cannot enter Done while an open blocker exists"
        );
    });
});
