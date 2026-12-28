import { describe, expect, it } from "vitest";

import {
    canFetchPullRequestChecks,
    canFetchPullRequestFiles,
} from "@/features/git-integration/lib/can-fetch-git-data";

describe("canFetchPullRequestFiles", () => {
    it("allows guests to open diffs without a token", () => {
        expect(
            canFetchPullRequestFiles({
                isGuest: true,
                prNumber: 42,
                repoFullName: "demo/plotops",
                token: null,
            })
        ).toBe(true);
    });

    it("requires a token for non-guest sessions", () => {
        expect(
            canFetchPullRequestFiles({
                isGuest: false,
                prNumber: 42,
                repoFullName: "demo/plotops",
                token: null,
            })
        ).toBe(false);
    });
});

describe("canFetchPullRequestChecks", () => {
    it("mirrors the PR files gate", () => {
        expect(
            canFetchPullRequestChecks({
                isGuest: true,
                prNumber: 7,
                repoFullName: "demo/plotops",
                token: null,
            })
        ).toBe(true);

        expect(
            canFetchPullRequestChecks({
                isGuest: false,
                prNumber: 7,
                repoFullName: "demo/plotops",
                token: null,
            })
        ).toBe(false);
    });
});
