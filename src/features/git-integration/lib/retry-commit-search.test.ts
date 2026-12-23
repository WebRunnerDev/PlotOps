import { describe, expect, it } from "vitest";

import { GitHubApiError } from "@/features/git-integration/api/github-git-api";
import { GitHubUnexpectedResponseError } from "@/features/git-integration/api/read-github-response";

import { shouldRetryCommitSearch } from "./retry-commit-search";

describe("shouldRetryCommitSearch", () => {
    it.each([401, 403, 404, 422, 429])(
        "a %i from GitHub is not retried",
        (status) => {
            const error = new GitHubApiError(status, "/search/commits");

            expect(shouldRetryCommitSearch(0, error)).toBe(false);
        }
    );

    it("an answer of an unexpected shape is not retried", () => {
        const error = new GitHubUnexpectedResponseError(
            "/search/commits",
            "items.0.sha: Invalid input"
        );

        expect(shouldRetryCommitSearch(0, error)).toBe(false);
    });

    it("a 502 from GitHub is retried", () => {
        const error = new GitHubApiError(502, "/search/commits");

        expect(shouldRetryCommitSearch(0, error)).toBe(true);
    });

    it("a network failure is retried", () => {
        expect(shouldRetryCommitSearch(0, new TypeError("fetch failed"))).toBe(
            true
        );
    });

    it("a failure is retried three times, not a fourth", () => {
        expect(shouldRetryCommitSearch(3, new TypeError("fetch failed"))).toBe(
            false
        );
    });
});
