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

describe("ProjectMoveSettings gating seam (TASK-341)", () => {
    it("Project settings show the move only to the Owner, outside Guest Mode", () => {
        const settings = read(
            "src/routes/(main)/projects/$projectId/settings.tsx"
        );

        expect(settings).toMatch(
            /<ProjectMoveSettings\s+canMove=\{isSettled && role === "owner" && !guest\}/
        );
    });

    it("renders nothing and asks the server for no targets without the right", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(/useProjectMoveTargets\(project\.id, canMove\)/);
        expect(ui).toMatch(/if \(!canMove\)\s*\{\s*return null;/);
    });

    it("keeps the button off while the chosen Team refuses the move", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(/disabled=\{!selected \|\| Boolean\(block\)\}/);
    });
});
