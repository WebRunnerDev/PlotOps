import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBoardCompletedVisibilityStore } from "./board-completed-visibility-store";
import { useBoardSortStore } from "./board-sort-store";
import { useBoardSubtaskVisibilityStore } from "./board-subtask-visibility-store";
import { useGitLinkRepositoryStore } from "./git-link-repository-store";
import { useTaskDrawerPreferencesStore } from "./task-drawer-preferences-store";

let saved: Map<string, string>;

/** Load `state` into a store as a release without versions saved it. */
function rehydrateFrom(
    store: {
        persist: {
            getOptions: () => { name?: string };
            rehydrate: () => unknown;
        };
    },
    state: unknown
) {
    saved.set(
        store.persist.getOptions().name!,
        JSON.stringify({ state, version: 0 })
    );
    store.persist.rehydrate();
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

describe("preferences saved before stores had a version", () => {
    it("Board sort is kept", () => {
        const sort = { direction: "desc", field: "priority" };
        rehydrateFrom(useBoardSortStore, { byBoardId: { "board-1": sort } });
        expect(useBoardSortStore.getState().getBoardSort("board-1")).toEqual(
            sort
        );
    });

    it("hidden completed Tasks are kept", () => {
        rehydrateFrom(useBoardCompletedVisibilityStore, {
            hideCompletedByBoardId: { "board-1": true },
        });
        expect(
            useBoardCompletedVisibilityStore.getState().hideCompleted("board-1")
        ).toBe(true);
    });

    it("hidden Subtasks are kept", () => {
        rehydrateFrom(useBoardSubtaskVisibilityStore, {
            hideSubtasksByBoardId: { "board-1": true },
        });
        expect(
            useBoardSubtaskVisibilityStore.getState().hideSubtasks("board-1")
        ).toBe(true);
    });

    it("the last Repository is kept", () => {
        rehydrateFrom(useGitLinkRepositoryStore, {
            lastRepositoryIdByKey: { "user-1:board-1": "repo-1" },
        });
        expect(
            useGitLinkRepositoryStore
                .getState()
                .lastRepositoryId("user-1", "board-1")
        ).toBe("repo-1");
    });

    it("the drawer side is kept", () => {
        rehydrateFrom(useTaskDrawerPreferencesStore, { drawerSide: "right" });
        expect(useTaskDrawerPreferencesStore.getState().drawerSide).toBe(
            "right"
        );
    });
});
