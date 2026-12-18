import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ProjectEpic, Task } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";

import { useBoardCardMaps } from "./use-board-card-maps";

const epic: ProjectEpic = {
    boardId: "board-1",
    color: "blue",
    doneCount: 0,
    id: "epic-1",
    isDone: false,
    key: "EPIC-1",
    pointsDone: 0,
    pointsTotal: 0,
    status: "doing",
    taskCount: 4,
    title: "Checkout",
    unestimatedCount: 4,
};
const label: ProjectLabel = {
    color: "blue",
    id: "label-1",
    name: "ui",
    projectId: "project-1",
};

function task(id: string, status: string, overrides: Partial<Task> = {}) {
    return {
        boardId: "board-1",
        createdAt: "2026-12-01T00:00:00.000Z",
        epicId: epic.id,
        id,
        key: `TASK-${id}`,
        labelIds: [label.id],
        status,
        title: `Task ${id}`,
        type: "task",
        ...overrides,
    } satisfies Task;
}

const parent = task("p", "doing");
const before = [
    task("a", "todo"),
    task("b", "todo"),
    parent,
    task("s", "todo", { parentId: "p" }),
    task("x", "review"),
];

/** A drag step moves card "a" from To Do to In Review, as the board's preview does. */
const moved = before.map((entry) =>
    entry.id === "a" ? { ...entry, status: "review" } : entry
);

/** A drag step moves Subtask "s" from To Do to Done. */
const subtaskDone = before.map((entry) =>
    entry.id === "s" ? { ...entry, status: "done" } : entry
);

/** Built once, as the board memoizes them: only the Tasks change on a drag step. */
const DONE_COLUMN_IDS = new Set(["done"]);
const EPICS_BY_ID = new Map([[epic.id, epic]]);
const LABELS_BY_ID = new Map([[label.id, label]]);

function mountMaps() {
    return renderHook(
        ({ tasks }) =>
            useBoardCardMaps({
                displayedTasks: tasks,
                doneColumnIds: DONE_COLUMN_IDS,
                epicsById: EPICS_BY_ID,
                labelsById: LABELS_BY_ID,
                tasks,
            }),
        { initialProps: { tasks: before } }
    );
}

describe("useBoardCardMaps after a drag step moves a card to another column", () => {
    it("keeps the Task list of a column the move did not touch", () => {
        const maps = mountMaps();
        const doing = maps.result.current.tasksByColumnId.get("doing");

        maps.rerender({ tasks: moved });

        expect(maps.result.current.tasksByColumnId.get("doing")).toBe(doing);
    });

    it.each([
        ["Labels", "labelsByTaskId", "b"],
        ["Epic", "epicByTaskId", "b"],
        ["Subtask progress", "subtaskProgressByTaskId", "p"],
    ] as const)(
        "keeps the %s of a card that did not move",
        (_name, map, taskId) => {
            const maps = mountMaps();
            const earlier = maps.result.current[map].get(taskId);

            maps.rerender({ tasks: moved });

            expect(earlier).toBeDefined();
            expect(maps.result.current[map].get(taskId)).toBe(earlier);
        }
    );
});

describe("useBoardCardMaps after a drag step moves a Subtask into a done column", () => {
    it("gives the Parent Task its new Subtask progress", () => {
        const maps = mountMaps();
        const earlier = maps.result.current.subtaskProgressByTaskId.get("p");

        maps.rerender({ tasks: subtaskDone });

        const progress = maps.result.current.subtaskProgressByTaskId.get("p");
        expect(earlier).toEqual({ done: 0, total: 1 });
        expect(progress).not.toBe(earlier);
        expect(progress).toEqual({ done: 1, total: 1 });
    });

    it("lists the Subtask in the done column", () => {
        const maps = mountMaps();

        maps.rerender({ tasks: subtaskDone });

        expect(
            maps.result.current.tasksByColumnId
                .get("done")
                ?.map((entry) => entry.id)
        ).toEqual(["s"]);
    });
});
