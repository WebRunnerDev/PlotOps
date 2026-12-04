import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function count(text: string, needle: string) {
    return text.split(needle).length - 1;
}

describe("useBoardTasks archive lifecycle batch seam", () => {
    it("exposes restoreTasks and deleteTasks that reuse single-record mutations", () => {
        const source = fs.readFileSync(
            path.join(dirname, "use-board-tasks.ts"),
            "utf8"
        );

        expect(source).toMatch(/const restoreTasks = \(/);
        expect(source).toMatch(/const deleteTasks = async/);
        expect(source).toMatch(/restoreTasks,/);
        expect(source).toMatch(/deleteTasks,/);
        expect(source).toMatch(
            /restoreTask:\s*async\s*\(taskId:\s*string\)\s*=>\s*\{\s*await restoreTaskMutation\.mutateAsync\(taskId\)/
        );
        // A single delete throws its own error (the drawer toasts the
        // refusal); the bulk one reports an outcome instead.
        const single = source.indexOf(
            "const deleteTask = async (taskId: string)"
        );
        expect(single, "deleteTask").toBeGreaterThan(-1);
        expect(
            source.indexOf("await deleteTaskMutation.mutateAsync(", single)
        ).toBeGreaterThan(single);
        expect(source).toMatch(/deleteTask,/);
    });

    it("a bulk delete refreshes the archive and the Board once, after the run, not per Task", () => {
        const source = fs.readFileSync(
            path.join(dirname, "use-board-tasks.ts"),
            "utf8"
        );
        const archived = "queryKey: taskKeys.archived(projectId, boardId)";

        // Each delete of a bulk run skips its own settle refresh, failed or
        // not; a single delete keeps it.
        const mutation = source.slice(
            source.indexOf("const deleteTaskMutation = useMutation("),
            source.indexOf("const archiveTaskMutation = useMutation(")
        );
        const onError = mutation.slice(
            mutation.indexOf("onError:"),
            mutation.indexOf("onSettled:")
        );
        const onSettled = mutation.slice(mutation.indexOf("onSettled:"));
        expect(onError.indexOf("variables.rollback()")).toBeGreaterThan(-1);
        for (const [name, body] of [
            ["onError", onError],
            ["onSettled", onSettled],
        ] as const) {
            const skip = body.indexOf("variables.bulk");
            expect(skip, name).toBeGreaterThan(-1);
            expect(body.indexOf(archived), name).toBeGreaterThan(skip);
        }
        expect(onSettled.indexOf("requestTasksRefresh(")).toBeGreaterThan(
            onSettled.indexOf("variables.bulk")
        );

        // The bulk run marks its deletes and refreshes once when it is over.
        const start = source.indexOf("const deleteTasks = async");
        const body = source.slice(
            start,
            source.indexOf("const restoreTasks", start)
        );
        const run = body.indexOf("runEachSettledChildrenFirst(");
        expect(body.indexOf("bulk: true", run)).toBeGreaterThan(run);
        const after = body.slice(body.indexOf("of skipped)"));
        expect(count(after, archived)).toBe(1);
        expect(count(after, "requestTasksRefresh(")).toBe(1);
    });
});
