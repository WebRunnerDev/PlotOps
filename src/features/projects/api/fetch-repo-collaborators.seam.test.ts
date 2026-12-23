import { afterEach, describe, expect, it, vi } from "vitest";

import {
    GitHubUnexpectedResponseError,
    isGitHubApiError,
} from "@/features/git-integration";
import { fetchRepoCollaborators } from "@/features/projects/api/github-api";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("fetchRepoCollaborators", () => {
    it("maps collaborator payload and enrich from public user email when missing", async () => {
        const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes("/collaborators")) {
                return {
                    json: async () => [
                        {
                            avatar_url: "https://example.com/alice.png",
                            email: "alice@example.com",
                            id: 11,
                            login: "alice",
                        },
                        {
                            avatar_url: "https://example.com/bob.png",
                            id: 22,
                            login: "bob",
                        },
                    ],
                    ok: true,
                };
            }
            if (url.endsWith("/users/bob")) {
                return {
                    json: async () => ({ email: "bob@example.com" }),
                    ok: true,
                };
            }
            return {
                json: async () => ({}),
                ok: true,
            };
        });
        vi.stubGlobal("fetch", fetchMock);

        const result = await fetchRepoCollaborators("acme", "widgets", "tok");

        expect(result).toEqual([
            {
                avatarUrl: "https://example.com/alice.png",
                email: "alice@example.com",
                id: 11,
                login: "alice",
            },
            {
                avatarUrl: "https://example.com/bob.png",
                email: "bob@example.com",
                id: 22,
                login: "bob",
            },
        ]);
        expect(
            fetchMock.mock.calls.some((call) =>
                String(call[0]).includes("/repos/acme/widgets/collaborators")
            )
        ).toBe(true);
        expect(
            fetchMock.mock.calls.some((call) =>
                String(call[0]).endsWith("/users/bob")
            )
        ).toBe(true);
        expect(
            fetchMock.mock.calls.some((call) =>
                String(call[0]).endsWith("/users/alice")
            )
        ).toBe(false);
    });

    it("throws the shared GitHubApiError with the status when the request fails", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => ({
                ok: false,
                status: 403,
                statusText: "Forbidden",
            }))
        );

        const error: unknown = await fetchRepoCollaborators(
            "acme",
            "widgets",
            "tok"
        ).catch((error_: unknown) => error_);
        expect(isGitHubApiError(error) && error.status).toBe(403);
    });

    it("rejects a collaborator without a login with an error naming the collaborators path and the field", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => ({
                json: async () => [{ avatar_url: "", id: 11 }],
                ok: true,
            }))
        );

        const error: unknown = await fetchRepoCollaborators(
            "acme",
            "widgets",
            "tok"
        ).catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(GitHubUnexpectedResponseError);
        expect(error).toMatchObject({
            path: "/repos/acme/widgets/collaborators",
        });
        expect(String(error)).toContain("0.login");
    });

    it("leaves a collaborator without email when their profile's email is not text", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async (input: RequestInfo | URL) => ({
                json: async () =>
                    String(input).includes("/collaborators")
                        ? [{ id: 22, login: "bob" }]
                        : { email: 42 },
                ok: true,
            }))
        );

        const result = await fetchRepoCollaborators("acme", "widgets", "tok");

        expect(result).toEqual([
            { avatarUrl: "", email: null, id: 22, login: "bob" },
        ]);
    });
});
