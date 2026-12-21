import { describe, expect, it } from "vitest";

import {
    doneColumnIdSet,
    hideCompletedBoardTasks,
    resolveHideCompletedTasks,
} from "./board-completed-visibility";

describe("hideCompletedBoardTasks", () => {
    const doneColumnIds = new Set(["done"]);

    const tasks = [
        { id: "open", status: "todo" },
        { id: "finished", status: "done" },
    ];

    it("returns all tasks when hide is off", () => {
        expect(hideCompletedBoardTasks(tasks, doneColumnIds, false)).toEqual(
            tasks
        );
    });

    it("drops tasks in Done columns when hide is on", () => {
        expect(
            hideCompletedBoardTasks(tasks, doneColumnIds, true).map(
                (task) => task.id
            )
        ).toEqual(["open"]);
    });

    it("is a no-op when no Done column is configured", () => {
        expect(hideCompletedBoardTasks(tasks, new Set(), true)).toEqual(tasks);
    });
});

describe("doneColumnIdSet", () => {
    it("collects ids of columns marked Done", () => {
        expect(
            doneColumnIdSet([
                { id: "todo", isDone: false },
                { id: "done", isDone: true },
                { id: "released", isDone: true },
            ])
        ).toEqual(new Set(["done", "released"]));
    });
});

describe("resolveHideCompletedTasks", () => {
    const tasks = [
        { id: "open", status: "todo" },
        { id: "finished", status: "done" },
    ];

    it("shows every Task when hide is off, the columns still loading", () => {
        expect(
            resolveHideCompletedTasks(tasks, {
                columnsLoad: "loading",
                doneColumnIds: new Set(),
                hideCompleted: false,
            })
        ).toEqual({ kind: "ready", tasks });
    });

    it.each(["loading", "error"] as const)(
        "is %s, neither hiding nor showing Done Tasks, when hide is on and the columns request is in that state",
        (columnsLoad) => {
            expect(
                resolveHideCompletedTasks(tasks, {
                    columnsLoad,
                    doneColumnIds: new Set(),
                    hideCompleted: true,
                })
            ).toEqual({ kind: columnsLoad });
        }
    );

    it("drops Tasks in Done columns when hide is on and the columns loaded", () => {
        expect(
            resolveHideCompletedTasks(tasks, {
                columnsLoad: "ready",
                doneColumnIds: new Set(["done"]),
                hideCompleted: true,
            })
        ).toEqual({ kind: "ready", tasks: [tasks[0]] });
    });
});
