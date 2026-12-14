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

    // query-load-view.ts: the targets and the Team members load as one view;
    // a failed refetch over loaded data keeps it, and nothing names people
    // as "Unknown user" while the members are not in.
    it.each([
        ["targets", /\btargets: toQueryLoad\(targets\),/],
        ["members", /\bmembers: toQueryLoad\(members\),/],
    ])("feeds the %s query to the load view", (_, wiring) => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(/const load = resolveQueryLoadView\(\{/);
        expect(ui).toMatch(wiring);
    });

    it("branches on the load view, not on a query's own flags", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).not.toMatch(
            /\b(?:targets|members)\.(?:isPending|isLoading|isError)\b/
        );
        expect(ui).not.toMatch(/members\.data \?\? \[\]/);
        expect(ui).toMatch(/load\.kind === "loading"/);
        expect(ui).toMatch(/load\.kind === "error"/);
    });

    it("refetches each failed query from Retry", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(
            /if \(load\.failed\.includes\("targets"\)\)\s*void targets\.refetch\(\);/
        );
        expect(ui).toMatch(
            /if \(load\.failed\.includes\("members"\)\)\s*void members\.refetch\(\);/
        );
    });

    it("announces loading as a status with text", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(
            /role="status"[^>]*>\s*<span className="sr-only">\s*\{t\("settings\.move\.loading"\)\}/
        );
        expect(ui).not.toMatch(/aria-busy/);
    });

    it("names every person who loses access in the confirm", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(/names: leaving\.join\(", "\)/);
    });

    it("keeps the button off while the chosen Team refuses the move", () => {
        const ui = read("src/features/projects/ui/project-move-settings.tsx");

        expect(ui).toMatch(/disabled=\{!selected \|\| Boolean\(block\)\}/);
    });
});
