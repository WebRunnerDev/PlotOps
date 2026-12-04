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
        const refresh = "refreshAfterDelete();";

        // One refresh for every delete path: the Board and the archive.
        const helperStart = source.indexOf("const refreshAfterDelete = () =>");
        expect(helperStart, "refreshAfterDelete").toBeGreaterThan(-1);
        const helper = source.slice(
            helperStart,
            source.indexOf("\n    };", helperStart)
        );
        expect(count(helper, "requestTasksRefresh(")).toBe(1);
        expect(count(helper, archived)).toBe(1);

        // Each delete of a bulk run skips its own settle refresh, failed or
        // not; a single delete keeps it. onError only rolls back: onSettled
        // runs after it anyway.
        const mutationStart = source.indexOf(
            "const deleteTaskMutation = useMutation("
        );
        const mutationEnd = source.indexOf(
            "const archiveTaskMutation = useMutation("
        );
        expect(mutationStart, "deleteTaskMutation").toBeGreaterThan(-1);
        expect(mutationEnd, "archiveTaskMutation").toBeGreaterThan(
            mutationStart
        );
        const mutation = source.slice(mutationStart, mutationEnd);
        const onErrorAt = mutation.indexOf("onError:");
        const onSettledAt = mutation.indexOf("onSettled:");
        expect(onErrorAt, "onError").toBeGreaterThan(-1);
        expect(onSettledAt, "onSettled").toBeGreaterThan(onErrorAt);
        const onError = mutation.slice(onErrorAt, onSettledAt);
        const onSettled = mutation.slice(onSettledAt);
        expect(onError.indexOf("variables.rollback()")).toBeGreaterThan(-1);
        expect(onError.indexOf(refresh)).toBe(-1);
        expect(onError.indexOf(archived)).toBe(-1);
        const skip = onSettled.indexOf("variables.bulk");
        expect(skip, "onSettled skips a bulk delete").toBeGreaterThan(-1);
        expect(onSettled.indexOf(refresh)).toBeGreaterThan(skip);

        // The bulk run marks its deletes and refreshes once when it is over.
        const start = source.indexOf("const deleteTasks = async");
        expect(start, "deleteTasks").toBeGreaterThan(-1);
        const body = source.slice(
            start,
            source.indexOf("const restoreTasks", start)
        );
        const run = body.indexOf("runEachSettledChildrenFirst(");
        expect(run, "runEachSettledChildrenFirst").toBeGreaterThan(-1);
        expect(body.indexOf("bulk: true", run)).toBeGreaterThan(run);
        const skipped = body.indexOf("of skipped)");
        expect(skipped, "of skipped)").toBeGreaterThan(run);
        const after = body.slice(skipped);
        expect(count(after, refresh)).toBe(1);
        expect(count(body.slice(0, skipped), refresh)).toBe(0);
    });

    it("hiding a Task for delete cancels an archive fetch in flight first", () => {
        const source = fs.readFileSync(
            path.join(dirname, "use-board-tasks.ts"),
            "utf8"
        );
        const start = source.indexOf("const hideTaskForDelete = (");
        expect(start, "hideTaskForDelete").toBeGreaterThan(-1);
        const body = source.slice(
            start,
            source.indexOf("const deleteTask = async", start)
        );

        const cancel = body.indexOf("queryClient.cancelQueries(");
        const write = body.indexOf("queryClient.setQueryData<Task[]>(");
        expect(cancel, "cancelQueries").toBeGreaterThan(-1);
        expect(write, "cancel before the write").toBeGreaterThan(cancel);
        const exact = body.indexOf("exact: true", cancel);
        expect(exact, "only the archive query").toBeGreaterThan(cancel);
        expect(exact).toBeLessThan(write);
    });
});
