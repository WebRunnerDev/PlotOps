import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { BoardTasksCache, Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";
import { editTasksOptimistically } from "@/features/tasks";

import { showSprintMembershipMove } from "./show-sprint-membership-move";

const projectId = "proj_1";
const boardId = "board_1";
const boardKey = taskKeys.board(projectId, boardId);

function setup(tasks: Task[]) {
    const queryClient = new QueryClient();
    queryClient.setQueryData<BoardTasksCache>(boardKey, {
        taskPositions: new Map(tasks.map((item, index) => [item.id, index])),
        tasks,
    });
    const taskById = (id: string) =>
        queryClient
            .getQueryData<BoardTasksCache>(boardKey)!
            .tasks.find((item) => item.id === id);
    return { queryClient, taskById };
}

function task(id: string, overrides: Partial<Task> = {}): Task {
    return {
        boardId,
        createdAt: "2026-01-01T00:00:00.000Z",
        id,
        key: id.toUpperCase(),
        status: "todo",
        title: `Title ${id}`,
        type: "task",
        ...overrides,
    };
}

describe("showSprintMembershipMove", () => {
    it("shows the Task in the Sprint at once", () => {
        const { queryClient, taskById } = setup([task("a")]);

        showSprintMembershipMove(queryClient, projectId, boardId, [
            { sprintId: "sprint_1", sprintPosition: 0, taskId: "a" },
        ]);

        expect(taskById("a")?.sprintId).toBe("sprint_1");
        expect(taskById("a")?.sprintPosition).toBe(0);
    });

    it("a failed move into a Sprint keeps another Task's title edit still in flight", () => {
        const { queryClient, taskById } = setup([task("a"), task("b")]);

        const rollback = showSprintMembershipMove(
            queryClient,
            projectId,
            boardId,
            [{ sprintId: "sprint_1", sprintPosition: 0, taskId: "a" }]
        );
        editTasksOptimistically(queryClient, projectId, boardId, (current) => ({
            ...current,
            tasks: current.tasks.map((item) =>
                item.id === "b" ? { ...item, title: "Renamed" } : item
            ),
        }));
        rollback();

        expect(taskById("a")?.sprintId).toBeUndefined();
        expect(taskById("a")?.sprintPosition).toBeUndefined();
        expect(taskById("b")?.title).toBe("Renamed");
    });

    it("a failed move out of a Sprint puts the Task back in it, in place", () => {
        const { queryClient, taskById } = setup([
            task("a", { sprintId: "sprint_1", sprintPosition: 3 }),
        ]);

        const rollback = showSprintMembershipMove(
            queryClient,
            projectId,
            boardId,
            [{ sprintId: null, sprintPosition: null, taskId: "a" }]
        );
        expect(taskById("a")?.sprintId).toBeUndefined();
        rollback();

        expect(taskById("a")?.sprintId).toBe("sprint_1");
        expect(taskById("a")?.sprintPosition).toBe(3);
    });
});
