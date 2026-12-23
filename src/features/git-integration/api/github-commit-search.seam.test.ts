import { afterEach, describe, expect, it, vi } from "vitest";

import { searchCommitsByTaskKey } from "@/features/git-integration/api/github-commit-search";
import { GitHubUnexpectedResponseError } from "@/features/git-integration/api/read-github-response";

const ITEM = {
    author: {},
    commit: { author: null, message: "feat: login form (WEB-12)" },
    html_url: "https://github.com/acme/web/commit/aaa111",
    repository: { full_name: "acme/web" },
    sha: "aaa111",
};

function stubSearch(body: unknown) {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ json: async () => body, ok: true, status: 200 }))
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("searchCommitsByTaskKey", () => {
    it("reads a commit whose GitHub author is an empty object and whose git author is null", async () => {
        stubSearch({ items: [ITEM] });

        const result = await searchCommitsByTaskKey(
            ["acme/web"],
            "WEB-12",
            "tok"
        );

        expect(result).toEqual({
            "acme/web": [
                {
                    author: {
                        avatar_url: null,
                        date: null,
                        login: null,
                        name: null,
                    },
                    message: "feat: login form (WEB-12)",
                    sha: "aaa111",
                    url: "https://github.com/acme/web/commit/aaa111",
                },
            ],
        });
    });

    it("rejects an item without a sha with an error naming the search path and the field", async () => {
        stubSearch({ items: [{ ...ITEM, sha: undefined }] });

        const error: unknown = await searchCommitsByTaskKey(
            ["acme/web"],
            "WEB-12",
            "tok"
        ).catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(GitHubUnexpectedResponseError);
        expect(error).toMatchObject({ path: "/search/commits" });
        expect(String(error)).toContain("items.0.sha");
    });
});
