import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { persist } from "zustand/middleware";
import { createStore } from "zustand/vanilla";

import { savedStateOptions } from "./saved-state";

type SizeState = { setSize: (size: number) => void; size: number };

const NAME = "plotops:size-test";
let saved: Map<string, string>;

/** What a store with the shared options reads from `localStorage` at start. */
function createSizeStore() {
    return createStore<SizeState>()(
        persist(
            (set) => ({ setSize: (size) => set({ size }), size: 1 }),
            savedStateOptions({
                name: NAME,
                partialize: (state) => ({ size: state.size }),
                schema: z.object({ size: z.number() }),
            })
        )
    );
}

beforeEach(() => {
    saved = new Map();
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => saved.get(key) ?? null,
        removeItem: (key: string) => saved.delete(key),
        setItem: (key: string, value: string) => saved.set(key, value),
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("savedStateOptions", () => {
    it("a new store reads what the last one saved", () => {
        createSizeStore().getState().setSize(5);

        expect(createSizeStore().getState().size).toBe(5);
    });

    it("state saved before stores had a version is kept and saved as version 1", () => {
        saved.set(NAME, JSON.stringify({ state: { size: 5 }, version: 0 }));

        expect(createSizeStore().getState().size).toBe(5);
        expect(JSON.parse(saved.get(NAME)!)).toEqual({
            state: { size: 5 },
            version: 1,
        });
    });

    it.each([
        ["a value of another type", { state: { size: "5" }, version: 1 }],
        ["an old version in another shape", { state: { width: 5 } }],
        ["no state", { version: 1 }],
        ["state null", { state: null, version: 1 }],
    ])("%s leaves the store at its defaults, usable", (_name, value) => {
        saved.set(NAME, JSON.stringify(value));
        const store = createSizeStore();

        expect(store.getState().size).toBe(1);
        store.getState().setSize(7);
        expect(createSizeStore().getState().size).toBe(7);
    });

    it("text that is not JSON leaves the store at its defaults", () => {
        saved.set(NAME, "{broken");

        expect(createSizeStore().getState().size).toBe(1);
    });
});
