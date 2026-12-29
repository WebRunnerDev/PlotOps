import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readUi(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

describe("AddProjectDialog name-only seam", () => {
    it("offers Connect GitHub vs Name only modes and null-github create path", () => {
        const dialog = readUi("add-project-dialog.tsx");

        expect(dialog).toMatch(/createProjectModeGitHub/);
        expect(dialog).toMatch(/createProjectModeNameOnly/);
        expect(dialog).toMatch(/mode:\s*"name-only"/);
        expect(dialog).toMatch(/mode:\s*"github"/);
        expect(dialog).toMatch(/isValidProjectName/);
        expect(dialog).toMatch(/isValidProjectSlug/);
        expect(dialog).toMatch(/ScrollArea/);
        expect(dialog).not.toMatch(/overflow-y-auto/);
        expect(dialog).not.toMatch(/mutateAsync\(\{\s*repo,/);
    });
});

describe("AddProjectDialog taken name or Repository", () => {
    it("asks isAlreadyTaken, which knows the Guest error too, in both modes", () => {
        const dialog = readUi("add-project-dialog.tsx");

        expect(dialog).toMatch(/isAlreadyTaken\(connectError\)/);
        expect(dialog).toMatch(/isAlreadyTaken\(createError\)/);
    });
});

describe("AddProjectDialog multi-repo seam (ADR 0035)", () => {
    it("selects several repos up to the Repository cap in one create call", () => {
        const dialog = readUi("add-project-dialog.tsx");

        expect(dialog).toMatch(/<RepoOption/);
        expect(readUi("repo-option.tsx")).toMatch(/<Checkbox/);
        expect(dialog).toMatch(/repos:\s*selectedRepos/);
        expect(dialog).toMatch(/canAddRepositoryToProject/);
        expect(dialog).toMatch(/PROJECT_REPOSITORIES_CAP/);
        expect(dialog).toMatch(/defaultProjectNameFromRepos/);
    });

    it("shows repos already linked in the Team as disabled with a reason", () => {
        const dialog = readUi("add-project-dialog.tsx");

        expect(readUi("repo-option.tsx")).toMatch(
            /createProjectRepoAlreadyLinked/
        );
        expect(dialog).toMatch(/linkedProjectByRepoId/);
    });
});

describe("AddProjectDialog collaborator suggest seam", () => {
    it("after GitHub connect with token, opens skippable collaborator suggest step", () => {
        const dialog = readUi("add-project-dialog.tsx");

        expect(dialog).toMatch(/SuggestCollaboratorsStep/);
        expect(dialog).toMatch(/suggest-collaborators/);
        expect(dialog).toMatch(/collaboratorSuggestTitle/);
        expect(dialog).toMatch(/accessToken/);
    });
});
