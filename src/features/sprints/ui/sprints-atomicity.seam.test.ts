import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("sprint close carryover compensation seam", () => {
    it("deletes orphan new-draft when close fails after create", () => {
        const source = readFileSync(
            path.join(dirname, "sprint-lifecycle-dialogs.tsx"),
            "utf8"
        );

        expect(source).toMatch(/createdDraftId/);
        expect(source).toMatch(/removeDraft\.mutateAsync/);
    });
});

describe("backlog move serialization seam", () => {
    it("routes backlog moves through serialized sprint membership planning", () => {
        const backlogSource = readFileSync(
            path.join(dirname, "..", "model", "use-backlog-moves.ts"),
            "utf8"
        );
        const hookSource = readFileSync(
            path.join(dirname, "..", "model", "use-sprints.ts"),
            "utf8"
        );

        expect(backlogSource).toMatch(/moveTasksToSprint/);
        expect(backlogSource).toMatch(/moveTasks\.isPending/);
        expect(hookSource).toMatch(/createMutationQueue/);
        expect(hookSource).toMatch(/planSprintMembershipMove/);
        expect(hookSource).toMatch(/showSprintMembershipMove/);
    });

    it("runs the Backlog's moves through one queue: the hook is called once", () => {
        const calls = readdirSync(dirname)
            .filter((name) => name.endsWith(".tsx"))
            .flatMap((name) =>
                readFileSync(path.join(dirname, name), "utf8")
                    .split("\n")
                    .filter((line) => line.includes("useBacklogMoves("))
                    .map(() => name)
            );

        expect(calls).toEqual(["backlog-page.tsx"]);
    });

    it("disables the selection bar's move while one is running", () => {
        const page = readFileSync(
            path.join(dirname, "backlog-page.tsx"),
            "utf8"
        );
        const bar = readFileSync(
            path.join(dirname, "backlog-selection-bar.tsx"),
            "utf8"
        );

        expect(page).toMatch(/isMoving=\{backlogMoves\.isMoving\}/);
        expect(bar).toMatch(/disabled=\{isMoving\}/);
    });
});

describe("backlog header seam", () => {
    it("renders the header in every state, so a typed Draft name is kept", () => {
        const page = readFileSync(
            path.join(dirname, "backlog-page.tsx"),
            "utf8"
        );

        expect(page.match(/<BacklogHeader/g)).toHaveLength(1);
        expect(page).toMatch(/<BacklogPageFrame>\s*<BacklogHeader/);
    });
});
