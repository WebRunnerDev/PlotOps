import { describe, expect, it } from "vitest";

import { readTasksFile } from "@/features/tasks/ui/task-drawer.test-helper";

describe("TaskDrawer board select overflow seam", () => {
    it("truncates long board names inside the field grid", () => {
        const source = readTasksFile("ui/task-drawer-fields.tsx");

        expect(readTasksFile("ui/task-drawer-classes.ts")).toMatch(
            /FIELD_CONTROL_CLASS\s*=\s*"[^"]*min-w-0[^"]*overflow-hidden[^"]*"/
        );
        expect(source).toMatch(
            /className="flex min-w-0 flex-col gap-1\.5"[\s\S]*?htmlFor="task-board"[\s\S]*?id="task-board"[\s\S]*?<span className="min-w-0 flex-1 truncate text-left">/
        );
    });
});
