import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readModel(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

describe("useBoardTasks mutation error + clear seams", () => {
    it("toasts and restores cache on detail/status/drag errors", () => {
        const source = readModel("use-board-tasks.ts");

        expect(source).toMatch(
            /updateTaskDetailsMutation[\s\S]*onError:[\s\S]*toast\.error/
        );
        expect(source).toMatch(
            /updateTaskStatusMutation[\s\S]*onError:[\s\S]*toast\.error/
        );
        expect(source).toMatch(
            /moveTaskMutation[\s\S]*onError:[\s\S]*toast\.error/
        );
        expect(source).toMatch(/previousCache/);
    });

    it("rolls back only the failed archive / delete, not by a whole-Board reload", () => {
        const source = readModel("use-board-tasks.ts");

        for (const name of ["archiveTaskMutation", "deleteTaskMutation"]) {
            const onError = new RegExp(
                String.raw`const ${name} = useMutation\(\{[\s\S]*?onError: \([^)]*\) => \{([\s\S]*?)\n {8}\},`
            ).exec(source)?.[1];
            expect(onError, name).toMatch(/variables\.rollback\(\)/);
            expect(onError, name).not.toMatch(/requestTasksRefresh/);
        }
    });

    it("refetches after a drag cancelled with Escape", () => {
        const source = readModel("use-board-tasks.ts");

        const head = "rollbackTaskDragGesture: () => {";
        const start = source.indexOf(head);
        expect(start, head).toBeGreaterThan(-1);
        // The method closes at the first "}," indented like its own first line.
        const lineStart = source.lastIndexOf("\n", start) + 1;
        const indent = source.slice(lineStart, start);
        const end = source.indexOf(`\n${indent}},`, start);
        expect(end, "end of rollbackTaskDragGesture").toBeGreaterThan(start);
        const body = source.slice(start + head.length, end);

        const restore = body.indexOf("setQueryData(");
        const restoredFrom = body.indexOf("previousCache", restore);
        const refresh = body.indexOf(
            "requestTasksRefresh(queryClient, projectId);"
        );
        expect(restore, "setQueryData restore").toBeGreaterThan(-1);
        const restoreEnd = body.indexOf(");", restore);
        expect(restoredFrom, "restore from previousCache").toBeGreaterThan(
            restore
        );
        expect(restoreEnd, "previousCache inside setQueryData").toBeGreaterThan(
            restoredFrom
        );
        expect(refresh, "refresh after the restore").toBeGreaterThan(
            restoreEnd
        );
    });

    it("coalesces Realtime + move settle invalidation to avoid duplicate drag animation", () => {
        const source = readModel("use-board-tasks.ts");

        expect(source).toMatch(/taskMoveMutationKey/);
        expect(source).toMatch(/createTasksRealtimeInvalidationController/);
        expect(source).toMatch(/requestInvalidation/);
        expect(source).toMatch(/onMoveSettled/);
        expect(source).toMatch(
            /moveTaskMutation[\s\S]*onSettled:[\s\S]*guest[\s\S]*onMoveSettled/
        );
    });

    it("persists description/priority/label clears via null sentinel", () => {
        const source = readModel("use-board-tasks.ts");

        expect(source).toMatch(/description\?:\s*null\s*\|\s*string/);
        expect(source).toMatch(
            /priority\?:\s*null\s*\|\s*Task\["priority"\]|priority\?:\s*null\s*\|\s*TaskPriority/
        );
        expect(source).toMatch(/labelIds\?:\s*null\s*\|\s*string\[\]/);
        expect(source).toMatch(/updateTaskDetails\(/);
        expect(source).toMatch(/commitTaskDragGesture/);
        expect(source).toMatch(/persist:\s*false|persist\?:\s*boolean/);
    });

    it("leaves Activity and Notification fan-out to the database (ADR 0039)", () => {
        const source = readModel("use-board-tasks.ts");

        expect(source).not.toMatch(/notify\w*BestEffort/);
        expect(source).not.toMatch(
            /createNotificationsFor|createTaskNotifications/
        );
        expect(source).not.toMatch(
            /insertTaskActivityEvent|recordTaskActivity/
        );
        expect(source).not.toMatch(/buildTaskActivityChanges/);
        expect(source).toMatch(
            /updateTaskDetailsMutation[\s\S]*onSettled:[\s\S]*invalidateTaskActivity/
        );
    });
});
