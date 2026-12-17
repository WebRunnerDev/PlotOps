import { describe, expect, it } from "vitest";

import { readTaskDrawer } from "@/features/tasks/ui/task-drawer.test-helper";
import { readGithubPanel } from "@/features/tasks/ui/task-github-panel.test-helper";

describe("TaskGithubPanel Development Board Open PR gate", () => {
    it("passes Base branch only when the Board is a Development Board", () => {
        const panel = readGithubPanel();
        const drawer = readTaskDrawer();

        expect(panel).toMatch(/baseBranch:\s*null\s*\|\s*string/);
        expect(panel).toMatch(
            /const canOpenPr\s*=\s*[\s\S]*Boolean\(baseBranch\)/
        );
        expect(drawer).toMatch(/currentBoard\?\.isDevelopment/);
        expect(drawer).not.toMatch(
            /currentBoard\?\.baseBranch\s*\?\?\s*["']main["']/
        );
    });
});
