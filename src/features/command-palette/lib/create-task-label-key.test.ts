import { describe, expect, it } from "vitest";

import { createTaskLabelKey } from "./create-task-label-key";

describe("createTaskLabelKey", () => {
    it.each([
        ["bug", "command:createBugWithTitle"],
        ["epic", "command:createEpicWithTitle"],
        ["story", "command:createStoryWithTitle"],
        ["task", "command:createTaskWithTitle"],
    ] as const)("names a %s as %s", (taskType, key) => {
        expect(createTaskLabelKey(taskType)).toBe(key);
    });
});
