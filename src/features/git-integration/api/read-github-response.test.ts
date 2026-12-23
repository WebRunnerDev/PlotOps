import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
    GitHubUnexpectedResponseError,
    readGitHubResponse,
} from "@/features/git-integration/api/read-github-response";

const PATH = "/repos/o/r/pulls/7";

function response(status: number, json: () => Promise<unknown>): Response {
    return { json, ok: true, status } as Response;
}

describe("readGitHubResponse", () => {
    it("returns the fields the schema names from a body that matches it", async () => {
        const body = await readGitHubResponse(
            response(200, async () => ({ number: 7, title: "Demo" })),
            PATH,
            z.object({ number: z.number() })
        );

        expect(body).toEqual({ number: 7 });
    });

    it("rejects a body that is not JSON with an error naming the path", async () => {
        const error: unknown = await readGitHubResponse(
            response(200, async () => {
                throw new SyntaxError("Unexpected token <");
            }),
            PATH,
            z.object({ number: z.number() })
        ).catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(GitHubUnexpectedResponseError);
        expect(String(error)).toBe(
            `GitHubUnexpectedResponseError: GitHub API returned an unexpected response for ${PATH}: body is not JSON`
        );
    });

    it("names the wrong field but not the value GitHub sent in it", async () => {
        const error: unknown = await readGitHubResponse(
            response(200, async () => ({ title: "private-title-text" })),
            PATH,
            z.object({ title: z.number() })
        ).catch((error_: unknown) => error_);

        expect(String(error)).toContain("title: Invalid input");
        expect(String(error)).not.toContain("private-title-text");
    });

    it("lists three wrong fields and counts the rest", async () => {
        const error: unknown = await readGitHubResponse(
            response(200, async () => ({})),
            PATH,
            z.object({
                a: z.string(),
                b: z.string(),
                c: z.string(),
                d: z.string(),
                e: z.string(),
            })
        ).catch((error_: unknown) => error_);

        expect(String(error)).toMatch(/a: .*; b: .*; c: .*; and 2 more$/);
    });

    it("reads a 204 as no body without calling json", async () => {
        const body = await readGitHubResponse(
            response(204, () => Promise.reject(new SyntaxError("empty"))),
            PATH,
            z.undefined()
        );

        expect(body).toBeUndefined();
    });

    it("rejects a 204 where the schema expects a body", async () => {
        await expect(
            readGitHubResponse(
                response(204, () => Promise.reject(new SyntaxError("empty"))),
                PATH,
                z.object({ number: z.number() })
            )
        ).rejects.toThrow(
            `GitHub API returned an unexpected response for ${PATH}: body: Invalid input`
        );
    });

    it.each([
        ["an aborted request", new DOMException("aborted", "AbortError")],
        ["a connection dropped mid-body", new TypeError("network error")],
    ])(
        "passes %s through, not as a body that is not JSON",
        async (_case, failure) => {
            await expect(
                readGitHubResponse(
                    response(200, () => Promise.reject(failure)),
                    PATH,
                    z.object({ number: z.number() })
                )
            ).rejects.toBe(failure);
        }
    );
});
