import { describe, expect, it } from "vitest";

import type { TaskGitLink } from "@/entities/task";

import { gitLinkRowLabel } from "@/features/tasks/lib/git-link-row-label";

const web = { fullName: "acme/web", id: "web" };
const api = { fullName: "acme/api", id: "api" };
const pr = { number: 7, state: "open", url: "" } as const;

function label(link: Partial<TaskGitLink>, others: Array<typeof web>) {
    return gitLinkRowLabel(link as TaskGitLink, web, [
        { repository: web },
        ...others.map((repository) => ({ repository })),
    ]);
}

describe("gitLinkRowLabel", () => {
    it("is the Repository alone while it holds one Git link", () => {
        expect(label({ branchName: "feat/a", pr }, [api])).toBe("acme/web");
    });

    it("adds the branch when the Repository holds several", () => {
        expect(label({ branchName: "feat/a", pr }, [web])).toBe(
            "acme/web · feat/a"
        );
    });

    it("adds the PR when that Git link has no branch", () => {
        expect(label({ pr }, [web])).toBe("acme/web · PR #7");
    });
});
