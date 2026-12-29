// Guest Mode keeps Saved filters as `saved_filters` does
// (supabase/tests/saved_filters_test.sql). The visitor is the Owner of the
// demo Team, so the Role cases have no Guest twin; the rules on names, the
// stored query and the cap do.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedFilterInput } from "@/features/list/api/saved-filters-provider";

const BLOCKERS: SavedFilterInput = {
    name: "Release blockers",
    search: { c: "blocked:is", cols: "key,title", sort: "created.desc" },
    visibility: "team",
};

async function start() {
    const guestMode = await import("@/features/guest-mode");
    await guestMode.startGuestSession();
    const projectId = guestMode.getGuestSandbox()!.projects[0]!.id;
    const { resolveSavedFiltersProvider } =
        await import("@/features/list/api/resolve-saved-filters-provider");
    return { projectId, provider: resolveSavedFiltersProvider(true) };
}

function stubSessionStorage() {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    });
}

beforeEach(() => {
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("guest Saved filters", () => {
    it("saves a filter that reads back with its query, author and Project", async () => {
        const { projectId, provider } = await start();
        const { GUEST_SEED_ACTOR_ID } = await import("@/features/guest-mode");

        const created = await provider.createSavedFilter(projectId, BLOCKERS);

        expect(await provider.fetchSavedFilters(projectId)).toEqual([created]);
        expect(created).toMatchObject({
            authorId: GUEST_SEED_ACTOR_ID,
            name: "Release blockers",
            projectId,
            search: BLOCKERS.search,
            visibility: "team",
        });
    });

    it("keeps Saved filters out of the other Projects", async () => {
        const { projectId, provider } = await start();
        const { getGuestSandbox } = await import("@/features/guest-mode");
        const other = getGuestSandbox()!.projects[1]!.id;

        await provider.createSavedFilter(projectId, BLOCKERS);

        expect(await provider.fetchSavedFilters(other)).toEqual([]);
    });

    it("renames a filter, saves a new query over it and deletes it", async () => {
        const { projectId, provider } = await start();
        const created = await provider.createSavedFilter(projectId, BLOCKERS);

        const updated = await provider.updateSavedFilter(created.id, {
            name: "Blockers",
            search: { ...BLOCKERS.search, text: "login" },
        });
        expect(updated).toMatchObject({
            name: "Blockers",
            search: { ...BLOCKERS.search, text: "login" },
        });

        await provider.deleteSavedFilter(created.id);
        expect(await provider.fetchSavedFilters(projectId)).toEqual([]);
    });

    it("refuses a second team filter with the same name in another case", async () => {
        const { projectId, provider } = await start();
        await provider.createSavedFilter(projectId, BLOCKERS);

        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                name: "release BLOCKERS",
            })
        ).rejects.toMatchObject({ name: "AlreadyTakenError" });
    });

    it("lets a personal filter share its name with a team filter", async () => {
        const { projectId, provider } = await start();
        await provider.createSavedFilter(projectId, BLOCKERS);

        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                visibility: "personal",
            })
        ).resolves.toMatchObject({ visibility: "personal" });
    });

    it("refuses a blank name", async () => {
        const { projectId, provider } = await start();

        await expect(
            provider.createSavedFilter(projectId, { ...BLOCKERS, name: "  " })
        ).rejects.toMatchObject({ code: "23514" });
    });

    it("refuses a query with a key the List does not write", async () => {
        const { projectId, provider } = await start();
        const search: Record<string, string> = { c: "-", limit: "5" };

        await expect(
            provider.createSavedFilter(projectId, { ...BLOCKERS, search })
        ).rejects.toMatchObject({ code: "23514" });
    });

    it("stores a query whose conditions are joined by OR (`w`)", async () => {
        const { projectId, provider } = await start();
        const search = {
            c: "priority:is:urgent;assignee:isEmpty",
            w: "or(0,1)",
        };

        const created = await provider.createSavedFilter(projectId, {
            ...BLOCKERS,
            search,
        });

        expect(created.search).toEqual(search);
    });

    it("refuses to change a deleted filter as the table refuses a hidden one", async () => {
        const { projectId, provider } = await start();
        const created = await provider.createSavedFilter(projectId, BLOCKERS);
        await provider.deleteSavedFilter(created.id);

        await expect(
            provider.updateSavedFilter(created.id, { name: "Back" })
        ).rejects.toMatchObject({ code: "42501" });
    });

    it("refuses a 51st personal filter in a Project", async () => {
        const { projectId, provider } = await start();
        for (let index = 1; index <= 50; index += 1) {
            await provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                name: `Personal ${index}`,
                visibility: "personal",
            });
        }

        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                name: "Personal 51",
                visibility: "personal",
            })
        ).rejects.toMatchObject({ code: "P0001", hint: "saved_filters_cap" });
    });

    it("refuses a 51st team filter in a Project", async () => {
        const { projectId, provider } = await start();
        await fillTeamCap(provider, projectId);

        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                name: "Team 51",
            })
        ).rejects.toMatchObject({ code: "P0001", hint: "saved_filters_cap" });
    });

    it("refuses to share a personal filter with the Team while the Project holds 50 team filters", async () => {
        const { projectId, provider } = await start();
        const personal = await provider.createSavedFilter(projectId, {
            ...BLOCKERS,
            name: "Mine",
            visibility: "personal",
        });
        await fillTeamCap(provider, projectId);

        await expect(
            provider.updateSavedFilter(personal.id, { visibility: "team" })
        ).rejects.toMatchObject({ code: "P0001", hint: "saved_filters_cap" });
    });

    // As stored: `{"text": "` + n characters + `"}` is n + 12 bytes.
    it("accepts a query of exactly 8 KiB as the table stores it", async () => {
        const { projectId, provider } = await start();

        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                search: { text: "x".repeat(8180) },
            })
        ).resolves.toMatchObject({ name: BLOCKERS.name });
    });

    it("refuses a query of 8 KiB and one byte as the table stores it", async () => {
        const { projectId, provider } = await start();

        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                search: { text: "x".repeat(8181) },
            })
        ).rejects.toMatchObject({ code: "23514" });
    });

    it("counts the query in UTF-8 bytes, not characters, as the table does", async () => {
        const { projectId, provider } = await start();

        // 4091 Cyrillic letters: 4103 characters stored, 8194 bytes.
        await expect(
            provider.createSavedFilter(projectId, {
                ...BLOCKERS,
                search: { text: "ж".repeat(4091) },
            })
        ).rejects.toMatchObject({ code: "23514" });
    });
});

async function fillTeamCap(
    provider: Awaited<ReturnType<typeof start>>["provider"],
    projectId: string
) {
    for (let index = 1; index <= 50; index += 1) {
        await provider.createSavedFilter(projectId, {
            ...BLOCKERS,
            name: `Team ${index}`,
        });
    }
}
