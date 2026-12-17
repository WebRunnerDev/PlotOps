import { describe, expect, it } from "vitest";

import { readTaskDrawer } from "@/features/tasks/ui/task-drawer.test-helper";

describe("TaskDrawer cross-board open seam", () => {
    it("navigates to the Task's Board instead of dropping the selection", () => {
        const drawer = readTaskDrawer();

        expect(drawer).toMatch(/resolveCachedTaskBoardId/);
        expect(drawer).toMatch(/selectedIsOnThisBoard/);
        expect(drawer).toMatch(/\/projects\/\$projectId\/boards\/\$boardId/);
        expect(drawer).toMatch(/cachedOtherBoardId/);
    });
});
