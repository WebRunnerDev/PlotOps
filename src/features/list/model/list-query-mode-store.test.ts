import { afterEach, describe, expect, it, vi } from "vitest";

import { useListQueryModeStore } from "./list-query-mode-store";

/** Read a value as a release without store versions saved it. */
function load(mode: unknown) {
    useListQueryModeStore.setState(useListQueryModeStore.getInitialState());
    const saved = JSON.stringify({ state: { mode }, version: 0 });
    vi.stubGlobal("localStorage", { getItem: () => saved, setItem: vi.fn() });
    void useListQueryModeStore.persist.rehydrate();
    return useListQueryModeStore.getState().mode;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("the List query mode saved by another release", () => {
    it("is kept when it is one the app knows", () => {
        expect(load("jql")).toBe("jql");
    });

    it("falls back to the default when it is not", () => {
        expect(load("sql")).toBe("basic");
    });
});
