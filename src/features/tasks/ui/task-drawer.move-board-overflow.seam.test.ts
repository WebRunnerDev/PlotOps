import { describe, expect, it } from "vitest";

import { readTasksFile } from "@/features/tasks/ui/task-drawer.test-helper";

describe("TaskDrawer move-to-board dialog overflow seam", () => {
    it("keeps long unbroken board names from expanding the dialog", () => {
        const moveDialog = readTasksFile("ui/task-move-board-dialog.tsx");

        expect(moveDialog).toMatch(
            /AlertDialogContent[\s\S]*?className="[^"]*min-w-0[^"]*"/
        );
        expect(moveDialog).toMatch(
            /AlertDialogTitle[\s\S]*?className="[^"]*wrap-anywhere[^"]*"/
        );
        expect(moveDialog).toMatch(
            /id="move-task-column"[\s\S]*?<span className="min-w-0 flex-1 truncate">/
        );
        expect(moveDialog).toMatch(
            /id="move-task-sprint"[\s\S]*?<span className="min-w-0 flex-1 truncate">/
        );
        expect(moveDialog).toMatch(/boards\.moveToSprint/);
    });
});
