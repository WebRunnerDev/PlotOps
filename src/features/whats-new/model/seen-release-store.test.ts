import { afterEach, describe, expect, it, vi } from "vitest";

import { useSeenReleaseStore } from "./seen-release-store";

/** Read a value as a release without store versions saved it. */
function load(lastSeenVersion: unknown) {
    useSeenReleaseStore.setState(useSeenReleaseStore.getInitialState());
    const saved = JSON.stringify({ state: { lastSeenVersion }, version: 0 });
    vi.stubGlobal("localStorage", { getItem: () => saved, setItem: vi.fn() });
    void useSeenReleaseStore.persist.rehydrate();
    return useSeenReleaseStore.getState().lastSeenVersion;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("the last seen release saved by another release", () => {
    it("is kept when it is one the app knows", () => {
        expect(load("1.4.0")).toBe("1.4.0");
    });

    it("falls back to the default when it is not", () => {
        expect(load(14)).toBe(null);
    });
});
