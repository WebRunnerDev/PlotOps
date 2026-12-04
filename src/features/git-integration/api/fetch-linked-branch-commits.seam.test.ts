import { afterEach, describe, expect, it, vi } from "vitest";

import {
    fetchLinkedBranchCommits,
    isGitHubApiError,
} from "@/features/git-integration/api/github-git-api";

afterEach(() => {
    vi.unstubAllGlobals();
});

const rawCommit = (sha: string, message: string) => ({
    author: { avatar_url: "https://avatars.example/u", login: "alice" },
    commit: {
        author: { date: "2026-12-03T07:00:00Z", name: "Alice" },
        message,
    },
    html_url: `https://github.com/o/r/commit/${sha}`,
    sha,
});

// GitHub's answer for list-commits with `sha=<deleted branch>` (BUG-177).
const branchGone = () =>
    Response.json(
        {
            documentation_url:
                "https://docs.github.com/rest/commits/commits#list-commits",
            message: "Not Found",
            status: "404",
        },
        { status: 404 }
    );

function github(routes: Record<string, () => Response>) {
    const fetchMock = vi.fn(async (input: string) => {
        const url = new URL(input);
        const route = Object.entries(routes).find(([path]) =>
            `${url.pathname}${url.search}`.startsWith(path)
        );
        return route ? route[1]() : Response.json({}, { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

describe("fetchLinkedBranchCommits", () => {
    it("lists the commits of a branch that still exists", async () => {
        github({
            "/repos/o/r/commits?": () =>
                Response.json([rawCommit("aaa111", "feat: form")]),
        });

        const commits = await fetchLinkedBranchCommits(
            "o/r",
            { branchName: "feat/TASK-1-form", prNumber: 7 },
            "token"
        );

        expect(commits.map((commit) => commit.sha)).toEqual(["aaa111"]);
    });

    it("takes the PR's commits when its head branch was deleted after merge", async () => {
        github({
            "/repos/o/r/commits?": branchGone,
            "/repos/o/r/pulls/321/commits?": () =>
                Response.json([
                    rawCommit("bbb222", "fix: tails"),
                    rawCommit("ccc333", "fix: review"),
                ]),
        });

        const commits = await fetchLinkedBranchCommits(
            "o/r",
            { branchName: "fix/draft47-tails-TASK-49", prNumber: 321 },
            "token"
        );

        expect(commits.map((commit) => commit.sha)).toEqual([
            "bbb222",
            "ccc333",
        ]);
    });

    it("answers no commits for a deleted branch without a PR", async () => {
        github({ "/repos/o/r/commits?": branchGone });

        await expect(
            fetchLinkedBranchCommits(
                "o/r",
                { branchName: "feat/TASK-39-0-lms295", prNumber: undefined },
                "token"
            )
        ).resolves.toEqual([]);
    });

    it("still fails on errors other than a missing branch", async () => {
        github({
            "/repos/o/r/commits?": () =>
                Response.json({ message: "Bad credentials" }, { status: 401 }),
        });

        const error = await fetchLinkedBranchCommits(
            "o/r",
            { branchName: "feat/TASK-1-form", prNumber: 7 },
            "token"
        ).catch((error_: unknown) => error_);

        expect(isGitHubApiError(error) && error.status).toBe(401);
    });
});
