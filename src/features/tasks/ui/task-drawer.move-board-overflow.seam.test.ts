import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readTasksFile } from "@/features/tasks/ui/task-drawer.test-helper";

describe("TaskDrawer move-to-board dialog overflow seam", () => {
    it("keeps long unbroken board names from expanding the dialog", () => {
        const moveDialog = readTasksFile("ui/task-move-board-dialog.tsx");

        // The dialog is a ConfirmDialog, which wraps every title (TASK-276).
        const confirmDialog = readFileSync(
            new URL("../../../shared/ui/confirm-dialog.tsx", import.meta.url),
            "utf8"
        );

        // Only the props of the dialog: a child's className doesn't count.
        const dialogProperties = /<ConfirmDialog\n([\s\S]*?)\n\s*>\n/.exec(
            moveDialog
        )?.[1];

        expect(dialogProperties).toMatch(/^\s*className="[^"]*min-w-0[^"]*"$/m);
        expect(confirmDialog).toMatch(
            /<AlertDialogHeader className="[^"]*min-w-0[^"]*"/
        );
        expect(confirmDialog).toMatch(
            /<AlertDialogTitle className="[^"]*wrap-anywhere[^"]*"/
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
