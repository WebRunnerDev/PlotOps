import { describe, expect, it } from "vitest";

import type { SavedFilter } from "@/features/list";
import type { QueryLoadView } from "@/shared/lib/query-load-view";

import { resolveOpenSavedFilter } from "./open-saved-filter";

const FILTER: SavedFilter = {
    authorId: "u-author",
    id: "f-1",
    name: "Release blockers",
    projectId: "p-1",
    search: { c: "blocked:is" },
    updatedAt: "2026-12-11T10:00:00.000Z",
    visibility: "team",
};

const LOADING: QueryLoadView<"filters"> = { kind: "loading" };
const FAILED: QueryLoadView<"filters"> = { failed: ["filters"], kind: "error" };
const READY: QueryLoadView<"filters"> = { kind: "ready" };

describe("resolveOpenSavedFilter", () => {
    it.each<[string, QueryLoadView<"filters">]>([
        ["loading", LOADING],
        ["failed", FAILED],
        ["loaded", READY],
    ])(
        "opens no filter when the URL names none and the filters are %s",
        (_, view) => {
            expect(
                resolveOpenSavedFilter({
                    filterId: undefined,
                    filters: view === READY ? [FILTER] : undefined,
                    view,
                })
            ).toEqual({ kind: "none" });
        }
    );

    it("holds the List while the filter the URL names is loading", () => {
        expect(
            resolveOpenSavedFilter({
                filterId: "f-1",
                filters: undefined,
                view: LOADING,
            })
        ).toEqual({ kind: "loading" });
    });

    it("holds the List when the Saved filters failed to load", () => {
        expect(
            resolveOpenSavedFilter({
                filterId: "f-1",
                filters: undefined,
                view: FAILED,
            })
        ).toEqual({ kind: "failed" });
    });

    it("opens the filter the URL names once loaded", () => {
        expect(
            resolveOpenSavedFilter({
                filterId: "f-1",
                filters: [FILTER],
                view: READY,
            })
        ).toEqual({ filter: FILTER, kind: "open" });
    });

    it("reports a filter the loaded list does not hold as missing", () => {
        expect(
            resolveOpenSavedFilter({
                filterId: "f-gone",
                filters: [FILTER],
                view: READY,
            })
        ).toEqual({ kind: "missing" });
    });

    it("does not report the filter this page is deleting as missing", () => {
        expect(
            resolveOpenSavedFilter({
                deletingId: "f-gone",
                filterId: "f-gone",
                filters: [FILTER],
                view: READY,
            })
        ).toEqual({ kind: "none" });
    });
});
