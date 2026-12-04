import { describe, expect, it } from "vitest";

import {
    runEachSettled,
    runEachSettledChildrenFirst,
} from "./run-each-settled";

describe("runEachSettled", () => {
    it("keeps going after a failure and reports which ids failed", async () => {
        const attempted: string[] = [];

        const outcome = await runEachSettled(["a", "b", "c"], async (id) => {
            attempted.push(id);
            if (id === "b") throw new Error("refused");
        });

        expect(attempted).toEqual(["a", "b", "c"]);
        expect(outcome.done).toEqual(["a", "c"]);
        expect(outcome.failed).toEqual(["b"]);
    });

    it("keeps the error of each failed id, so the caller can say why", async () => {
        const refusal = new Error("refused");

        const outcome = await runEachSettled(["a", "b"], async (id) => {
            if (id === "b") throw refusal;
        });

        expect([...outcome.errors]).toEqual([["b", refusal]]);
    });

    it("runs one at a time, in order", async () => {
        const events: string[] = [];

        await runEachSettled(["a", "b"], async (id) => {
            events.push(`start ${id}`);
            await Promise.resolve();
            events.push(`end ${id}`);
        });

        expect(events).toEqual(["start a", "end a", "start b", "end b"]);
    });
});

describe("runEachSettledChildrenFirst (bulk delete, #453)", () => {
    const tasks = [
        { id: "parent" },
        { id: "child_1", parentId: "parent" },
        { id: "child_2", parentId: "parent" },
        { id: "other" },
    ];

    it("runs Subtasks before their Parent Task and keeps going after a failure", async () => {
        const attempted: string[] = [];

        const outcome = await runEachSettledChildrenFirst(
            ["parent", "other", "child_1", "child_2"],
            tasks,
            async (id) => {
                attempted.push(id);
                if (id === "other") throw new Error("refused");
            }
        );

        expect(attempted.indexOf("child_1")).toBeLessThan(
            attempted.indexOf("parent")
        );
        expect(attempted.indexOf("child_2")).toBeLessThan(
            attempted.indexOf("parent")
        );
        expect(outcome.done.toSorted()).toEqual([
            "child_1",
            "child_2",
            "parent",
        ]);
        expect(outcome.failed).toEqual(["other"]);
        expect(outcome.errors.get("other")).toEqual(new Error("refused"));
        expect(outcome.skipped).toEqual([]);
    });

    it("does not try a Parent Task whose Subtask failed: it is skipped and counted as failed", async () => {
        const attempted: string[] = [];

        const outcome = await runEachSettledChildrenFirst(
            ["parent", "child_1", "child_2", "other"],
            tasks,
            async (id) => {
                attempted.push(id);
                if (id === "child_1") throw new Error("refused");
            }
        );

        expect(attempted).not.toContain("parent");
        expect(attempted).toContain("child_2");
        expect(attempted).toContain("other");
        expect(outcome.done.toSorted()).toEqual(["child_2", "other"]);
        expect(outcome.failed.toSorted()).toEqual(["child_1", "parent"]);
        expect(outcome.skipped).toEqual(["parent"]);
    });

    it("does not try a Task its client gate refuses: it fails with the gate's error and the rest go on", async () => {
        const attempted: string[] = [];
        const refusal = new Error("refused by the client gate");

        const outcome = await runEachSettledChildrenFirst(
            ["parent", "child_1", "other"],
            tasks,
            async (id) => {
                attempted.push(id);
            },
            { refuse: (id) => (id === "parent" ? refusal : undefined) }
        );

        expect(attempted.toSorted()).toEqual(["child_1", "other"]);
        expect(outcome.done.toSorted()).toEqual(["child_1", "other"]);
        expect(outcome.failed).toEqual(["parent"]);
        expect(outcome.errors.get("parent")).toBe(refusal);
        expect(outcome.skipped).toEqual(["parent"]);
    });

    it("a Parent Task the client gate refuses fails with the gate's error even when its selected Subtask failed", async () => {
        const refusal = new Error("refused by the client gate");

        const outcome = await runEachSettledChildrenFirst(
            ["parent", "child_1"],
            tasks,
            async (id) => {
                if (id === "child_1") throw new Error("delete failed");
            },
            { refuse: (id) => (id === "parent" ? refusal : undefined) }
        );

        expect(outcome.failed.toSorted()).toEqual(["child_1", "parent"]);
        expect(outcome.errors.get("parent")).toBe(refusal);
        expect(outcome.skipped).toEqual(["parent"]);
    });
});
