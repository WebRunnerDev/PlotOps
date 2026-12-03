import { describe, expect, it } from "vitest";

import { runEachSettled } from "./run-each-settled";

describe("runEachSettled", () => {
    it("keeps going after a failure and reports which ids failed", async () => {
        const attempted: string[] = [];

        const outcome = await runEachSettled(["a", "b", "c"], async (id) => {
            attempted.push(id);
            if (id === "b") throw new Error("refused");
        });

        expect(attempted).toEqual(["a", "b", "c"]);
        expect(outcome).toEqual({ done: ["a", "c"], failed: ["b"] });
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
