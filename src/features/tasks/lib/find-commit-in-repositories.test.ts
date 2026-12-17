import { beforeEach, describe, expect, it, vi } from "vitest";

import { findCommitInRepositories } from "@/features/tasks/lib/find-commit-in-repositories";

const { fetchCommitBySha } = vi.hoisted(() => ({ fetchCommitBySha: vi.fn() }));
vi.mock("@/features/git-integration", () => ({
    fetchCommitBySha,
    isGitHubApiError: (error: unknown) =>
        typeof error === "object" && error !== null && "status" in error,
}));

const repositories = [
    { fullName: "acme/web", id: "web" },
    { fullName: "acme/api", id: "api" },
];
const find = () =>
    findCommitInRepositories(
        repositories,
        "abc1234",
        "token",
        new AbortController().signal
    );

describe("findCommitInRepositories", () => {
    beforeEach(() => {
        fetchCommitBySha.mockReset();
    });

    it("looks in the next Repository after a 404", async () => {
        fetchCommitBySha
            .mockRejectedValueOnce({ status: 404 })
            .mockResolvedValueOnce({ sha: "abc1234ff" });
        await expect(find()).resolves.toEqual({ sha: "abc1234ff" });
        expect(
            fetchCommitBySha.mock.calls.map(([name]) => name as string)
        ).toEqual(["acme/web", "acme/api"]);
    });

    it("stops at another error", async () => {
        fetchCommitBySha.mockRejectedValueOnce({ status: 403 });
        await expect(find()).rejects.toEqual({ status: 403 });
        expect(fetchCommitBySha).toHaveBeenCalledTimes(1);
    });

    it("fails with the 404 when no Repository has the commit", async () => {
        fetchCommitBySha.mockRejectedValue({ status: 404 });
        await expect(find()).rejects.toEqual({ status: 404 });
    });
});
