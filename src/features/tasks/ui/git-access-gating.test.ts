import { describe, expect, it } from "vitest";

import { readTasksFile } from "@/features/tasks/ui/task-drawer.test-helper";
import { readGithubPanel } from "@/features/tasks/ui/task-github-panel.test-helper";

describe("Git UI Role gating seam", () => {
    it("gates Task Git writes on canEditTasks via Team-backed Project access", () => {
        const drawer = readTasksFile("ui/task-drawer.tsx");
        const access = readTasksFile("lib/resolve-task-drawer-access.ts");
        const github = readTasksFile("ui/task-drawer-github.tsx");
        const panel = readGithubPanel();

        // Project screens resolve Team Role via useProjectAccess → useTeamAccess.
        expect(drawer).toMatch(/useProjectAccess/);
        expect(drawer).toMatch(/const \{ canEdit, isArchived \} = access;/);
        expect(access).toMatch(/const canEdit = isSettled && canEditTasks/);
        expect(drawer).toMatch(
            /<TaskDrawerGithub[^>]*canEdit=\{canEdit\}[^>]*projectId=\{projectId\}/
        );
        expect(github).toMatch(
            /<TaskGithubPanel[\s\S]*canEdit=\{canEdit\}[\s\S]*projectId=\{projectId\}/
        );
        expect(panel).toMatch(/canEdit/);
        expect(panel).toMatch(/githubPanelNeedsRepo/);
        expect(panel).toMatch(/github\.connectRepo/);
        expect(panel).toMatch(/github\.unlinkBranch|unlinkBranch/);
        expect(panel).toMatch(/github\.generateBranch|generateBranch/);
        expect(panel).toMatch(/github\.linkBranch|linkBranch/);
        expect(panel).toMatch(/github\.linkPr|linkPr/);
        expect(panel).toMatch(/github\.unlinkPr|unlinkPr/);
        expect(panel).toMatch(/git\.viewDiff|viewDiff/);
    });

    it("hides Git write affordances when canEdit is false and keeps viewDiff", () => {
        const panel = readGithubPanel();

        // Write controls must be Role-gated (not always rendered).
        expect(panel).toMatch(/canEdit\s*&&|canEdit\s*\?/);
        // Diff for an already linked PR stays available without canEdit.
        expect(panel).toMatch(/git\.viewDiff/);
        expect(panel).not.toMatch(/canEdit\s*&&[\s\S]{0,80}git\.viewDiff/);
        expect(panel).not.toMatch(/canEdit\s*\?[\s\S]{0,80}git\.viewDiff/);
    });
});
