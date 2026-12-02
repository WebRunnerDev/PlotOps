import { describe, expect, it, vi } from "vitest";

import { BATCH_SIZE, collectTaskMediaGarbage } from "./task-media-gc.ts";

const URL_BASE = "https://example.supabase.co";

type Call = {
    body: unknown;
    headers: Record<string, string>;
    method: string;
    url: string;
};

function fakeFetch(
    orphanBatches: string[][],
    removeCount?: (names: string[]) => number
) {
    const calls: Call[] = [];
    let listed = 0;
    const fetchImpl = vi.fn(
        async (input: Request | string | URL, init?: RequestInit) => {
            const body = JSON.parse(String(init?.body)) as {
                prefixes?: string[];
            };
            calls.push({
                body,
                headers: init?.headers as Record<string, string>,
                method: String(init?.method),
                url: String(input),
            });
            if (String(input).endsWith("/rpc/task_media_orphan_paths")) {
                const names = orphanBatches[listed++] ?? [];
                return Response.json(names.map((name) => ({ name })));
            }
            const names = body.prefixes ?? [];
            const count = removeCount ? removeCount(names) : names.length;
            return Response.json(
                names.slice(0, count).map((name) => ({ name }))
            );
        }
    );
    return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
}

describe("collectTaskMediaGarbage", () => {
    it("removes each listed batch through the Storage API", async () => {
        const { calls, fetchImpl } = fakeFetch([["u/t/a.png", "u/t/b.png"]]);

        const result = await collectTaskMediaGarbage({
            fetchImpl,
            serviceRoleKey: "jwt-key",
            supabaseUrl: `${URL_BASE}/`,
        });

        expect(result).toEqual({ found: 2, removed: 2 });
        expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
            `POST ${URL_BASE}/rest/v1/rpc/task_media_orphan_paths`,
            `DELETE ${URL_BASE}/storage/v1/object/task-media`,
        ]);
        expect(calls[1].body).toEqual({ prefixes: ["u/t/a.png", "u/t/b.png"] });
        expect(calls[0].headers.Authorization).toBe("Bearer jwt-key");
    });

    it("keeps going while batches come back full", async () => {
        const full = Array.from(
            { length: BATCH_SIZE },
            (_, index) => `u/t/${index}.png`
        );
        const { fetchImpl } = fakeFetch([full, ["u/t/last.png"]]);

        const result = await collectTaskMediaGarbage({
            fetchImpl,
            serviceRoleKey: "jwt-key",
            supabaseUrl: URL_BASE,
        });

        expect(result).toEqual({
            found: BATCH_SIZE + 1,
            removed: BATCH_SIZE + 1,
        });
    });

    it("only lists in a dry run", async () => {
        const { calls, fetchImpl } = fakeFetch([["u/t/a.png"]]);

        const result = await collectTaskMediaGarbage({
            dryRun: true,
            fetchImpl,
            serviceRoleKey: "jwt-key",
            supabaseUrl: URL_BASE,
        });

        expect(result).toEqual({ found: 1, removed: 0 });
        expect(calls.every((call) => call.method === "POST")).toBe(true);
    });

    it("stops instead of looping when Storage removes nothing", async () => {
        const { fetchImpl } = fakeFetch(
            [["u/t/a.png"], ["u/t/a.png"]],
            () => 0
        );

        await expect(
            collectTaskMediaGarbage({
                fetchImpl,
                serviceRoleKey: "jwt-key",
                supabaseUrl: URL_BASE,
            })
        ).rejects.toThrow("removed none");
    });

    it("sends a new secret key only as apikey", async () => {
        const { calls, fetchImpl } = fakeFetch([[]]);

        await collectTaskMediaGarbage({
            fetchImpl,
            serviceRoleKey: "sb_secret_abc",
            supabaseUrl: URL_BASE,
        });

        expect(calls[0].headers.apikey).toBe("sb_secret_abc");
        expect(calls[0].headers.Authorization).toBeUndefined();
    });
});
