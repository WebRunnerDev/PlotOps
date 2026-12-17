import { describe, expect, it } from "vitest";

import { readTaskDrawer } from "@/features/tasks/ui/task-drawer.test-helper";

describe("task drawer description image persist seam", () => {
    it("waits for editor uploads before committing description", () => {
        const source = readTaskDrawer();

        expect(source).toMatch(/descriptionEditorReference/);
        expect(source).toMatch(/waitForIdle/);
        expect(source).toMatch(/await commitDescription\(\)/);
    });
});
