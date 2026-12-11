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
    guestMode.startGuestSession();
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
        ).rejects.toMatchObject({ code: "23505" });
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
});
