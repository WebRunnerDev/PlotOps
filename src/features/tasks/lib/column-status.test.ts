import { describe, expect, it } from "vitest";

import {
    blockerGroupTone,
    blockerState,
    resolveColumnStatus,
} from "./column-status";

const TODO = { id: "todo", isDone: false, name: "To Do" };
const SHIPPED = { id: "shipped", isDone: true, name: "Shipped" };
const columns = new Map([["board-a", [TODO, SHIPPED]]]);

describe("resolveColumnStatus", () => {
    it("names the column the Task sits in once the columns loaded", () => {
        expect(
            resolveColumnStatus(columns, "ready", {
                boardId: "board-a",
                status: "shipped",
            })
        ).toEqual({ column: SHIPPED, kind: "column" });
    });

    it("is missing when the loaded columns have no such column", () => {
        expect(
            resolveColumnStatus(columns, "ready", {
                boardId: "board-a",
                status: "gone",
            })
        ).toEqual({ kind: "missing" });
    });

    it.each(["loading", "error"] as const)(
        "is %s, not a column, while the columns request is in that state",
        (load) => {
            expect(
                resolveColumnStatus(new Map(), load, {
                    boardId: "board-a",
                    status: "shipped",
                })
            ).toEqual({ kind: load });
        }
    );
});

describe("blockerState", () => {
    it.each([
        ["done", { column: SHIPPED, kind: "column" }],
        ["open", { column: TODO, kind: "column" }],
        ["open", { kind: "missing" }],
        ["unknown", { kind: "loading" }],
        ["unknown", { kind: "error" }],
    ] as const)("is %s for a %j status", (state, status) => {
        expect(blockerState(status)).toBe(state);
    });
});

describe("blockerGroupTone", () => {
    it.each([
        ["blockedBy", ["open", "done"]],
        ["blockedBy", ["open", "unknown"]],
        ["resolvedBlocker", ["done", "done"]],
        ["unknownBlocker", ["unknown", "done"]],
        ["unknownBlocker", ["unknown"]],
    ] as const)("is %s for blockers %j", (tone, states) => {
        expect(blockerGroupTone(states)).toBe(tone);
    });
});
