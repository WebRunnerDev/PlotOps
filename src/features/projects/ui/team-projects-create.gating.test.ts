import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../.."
);

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

describe("Team projects create affordance seam", () => {
    it("opens AddProjectDialog for Owner/Admin without requiring GitHub token", () => {
        const page = read("src/features/projects/ui/team-projects-page.tsx");
        expect(page).toMatch(/AddProjectDialog/);
        expect(page).toMatch(/canCreateProject/);
        expect(page).toMatch(/canAddProject/);
        expect(page).toMatch(/teamId=\{teamId\}/);
        expect(page).toMatch(/addProject/);
        expect(page).toMatch(
            /canAddProject\s*&&\s*!isProjectCapReached\s*\?\s*\(\s*<AddProjectDialog/
        );
        expect(page).not.toMatch(
            /user\s*&&\s*githubAccessToken\s*&&\s*canCreateProject/
        );
        // Guest Mode creates Projects in the sandbox (ADR 0035, #333).
        expect(page).toMatch(
            /canAddProject = Boolean\(canCreateProject && \(guest \|\| user\)\)/
        );
    });

    it("closes the create affordance once the Team is at the Project cap", () => {
        const page = read("src/features/projects/ui/team-projects-page.tsx");
        expect(page).toMatch(/canAddProjectToTeam\(projects\.length\)/);
        expect(page).toMatch(/disabled=\{isProjectCapReached\}/);
        expect(page).toMatch(/addProjectCapReached/);
    });
});
