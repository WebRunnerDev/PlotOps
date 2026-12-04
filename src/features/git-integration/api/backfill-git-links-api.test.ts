import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/api/supabase", () => ({ supabase: {} }));

const { parseBackfillGitLinks } = await import("./backfill-git-links-api");

describe("parseBackfillGitLinks", () => {
    it("reads linked and updated counts and Repositories GitHub could not be read for", () => {
        expect(
            parseBackfillGitLinks({
                configured: true,
                linked: 3,
                repositories: [
                    { id: "a", status: "synced" },
                    { id: "b", status: "not_installed" },
                    { id: "c", status: "unavailable" },
                ],
                updated: 2,
            })
        ).toEqual({ configured: true, linked: 3, unavailable: 2, updated: 2 });
    });

    it("treats a malformed body as nothing linked", () => {
        expect(parseBackfillGitLinks(null)).toEqual({
            configured: false,
            linked: 0,
            unavailable: 0,
            updated: 0,
        });
        expect(
            parseBackfillGitLinks({
                linked: -1,
                repositories: "x",
                updated: "2",
            })
        ).toMatchObject({ linked: 0, unavailable: 0, updated: 0 });
    });
});
