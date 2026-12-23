import { afterEach, describe, expect, it, vi } from "vitest";

import { GitHubUnexpectedResponseError } from "@/features/git-integration";
import { fetchUserRepos } from "@/features/projects/api/github-api";

const REPO = {
    default_branch: "main",
    description: null,
    full_name: "acme/web",
    html_url: "https://github.com/acme/web",
    id: 7,
    name: "web",
    owner: { avatar_url: "https://example.com/acme.png", login: "acme" },
    private: true,
};

function stubRepos(body: unknown) {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
            headers: new Headers({ "x-oauth-scopes": "repo, read:user" }),
            json: async () => body,
            ok: true,
            status: 200,
        }))
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("fetchUserRepos", () => {
    it("returns the fields the app reads of each repository GitHub lists", async () => {
        stubRepos([{ ...REPO, stargazers_count: 3 }]);

        await expect(fetchUserRepos("tok")).resolves.toEqual([REPO]);
    });

    it("rejects a repository without a full name with an error naming the repos path and the field", async () => {
        stubRepos([{ ...REPO, full_name: undefined }]);

        const error: unknown = await fetchUserRepos("tok").catch(
            (error_: unknown) => error_
        );

        expect(error).toBeInstanceOf(GitHubUnexpectedResponseError);
        expect(error).toMatchObject({ path: "/user/repos" });
        expect(String(error)).toContain("0.full_name");
    });
});
