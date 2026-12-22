import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchPullRequest } from "@/features/git-integration/api/github-git-api";
import { GitHubUnexpectedResponseError } from "@/features/git-integration/api/read-github-response";

const PULL = {
    base: { ref: "dev" },
    body: null,
    created_at: "2026-07-28T10:00:00.000Z",
    draft: true,
    head: { ref: "feature/demo", sha: "abc123" },
    html_url: "https://github.com/org/repo/pull/42",
    mergeable: null,
    merged_at: null,
    number: 42,
    state: "open",
    title: "Demo",
    updated_at: "2026-07-28T11:00:00.000Z",
};

function stubPull(body: unknown) {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ json: async () => body, ok: true, status: 200 }))
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("fetchPullRequest", () => {
    it("maps a pull request GitHub sends", async () => {
        stubPull(PULL);

        await expect(fetchPullRequest("org/repo", 42, "tok")).resolves.toEqual({
            base_ref: "dev",
            body: null,
            created_at: "2026-07-28T10:00:00.000Z",
            draft: true,
            head_ref: "feature/demo",
            mergeable: null,
            merged_at: null,
            number: 42,
            state: "open",
            title: "Demo",
            updated_at: "2026-07-28T11:00:00.000Z",
            url: "https://github.com/org/repo/pull/42",
        });
    });

    it("reads a pull request without the optional draft field as not a draft", async () => {
        stubPull({ ...PULL, draft: undefined });

        const pr = await fetchPullRequest("org/repo", 42, "tok");

        expect(pr.draft).toBe(false);
    });

    it("rejects a state other than open or closed with an error naming the pull path and the field", async () => {
        stubPull({ ...PULL, state: "merged" });

        const error: unknown = await fetchPullRequest(
            "org/repo",
            42,
            "tok"
        ).catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(GitHubUnexpectedResponseError);
        expect(error).toMatchObject({ path: "/repos/org/repo/pulls/42" });
        expect(String(error)).toContain("state: Invalid option");
    });
});
