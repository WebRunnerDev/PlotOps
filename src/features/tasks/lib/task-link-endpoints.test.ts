import { describe, expect, it } from "vitest";

import { taskLinkEndpoints } from "./task-link-endpoints";

describe("taskLinkEndpoints", () => {
    it("keeps the task as source for an outgoing blocks link", () => {
        expect(
            taskLinkEndpoints("task-a", {
                direction: "outgoing",
                kind: "blocks",
                otherId: "task-b",
            })
        ).toEqual({
            kind: "blocks",
            sourceTaskId: "task-a",
            targetTaskId: "task-b",
        });
    });

    it("makes the other task the blocker for an incoming blocks link", () => {
        expect(
            taskLinkEndpoints("task-a", {
                direction: "incoming",
                kind: "blocks",
                otherId: "task-b",
            })
        ).toEqual({
            kind: "blocks",
            sourceTaskId: "task-b",
            targetTaskId: "task-a",
        });
    });

    it("keeps the stored direction of a relates_to link", () => {
        expect(
            taskLinkEndpoints("task-a", {
                direction: "incoming",
                kind: "relates_to",
                otherId: "task-b",
            })
        ).toEqual({
            kind: "relates_to",
            sourceTaskId: "task-b",
            targetTaskId: "task-a",
        });
    });
});
