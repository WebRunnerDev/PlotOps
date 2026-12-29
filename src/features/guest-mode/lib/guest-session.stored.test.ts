import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GuestSandbox } from "../model/types";

import {
    getGuestSandbox,
    isGuest,
    leaveGuestSession,
    startGuestSession,
    updateGuestSandbox,
} from "./guest-session";

const KEY = "plotops_guest_session";
let stored: Map<string, string>;

/** Start a session, then store it again as `edit` leaves it. */
async function storeEdited(
    edit: (session: { identity: unknown; sandbox: GuestSandbox }) => void
) {
    await startGuestSession();
    const session = JSON.parse(stored.get(KEY)!);
    edit(session);
    stored.set(KEY, JSON.stringify(session));
}

beforeEach(() => {
    stored = new Map();
    vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => stored.get(key) ?? null,
        removeItem: (key: string) => stored.delete(key),
        setItem: (key: string, value: string) => stored.set(key, value),
    });
});

afterEach(() => {
    leaveGuestSession();
    vi.unstubAllGlobals();
});

describe("a stored Guest Session", () => {
    it.each<[string, (sandbox: GuestSandbox) => void]>([
        ["a Task that is null", (s) => s.tasks.push(null as never)],
        ["a Task with no title", (s) => delete (s.tasks[0] as never)["title"]],
        [
            "a Board with no columns",
            (s) => delete (s.boards[0] as never)["columns"],
        ],
        ["a Label that is text", (s) => s.labels.push("red" as never)],
        ["no Tasks list", (s) => delete (s as Partial<GuestSandbox>).tasks],
    ])("with %s is no session", async (_name, breakSandbox) => {
        await storeEdited(({ sandbox }) => {
            breakSandbox(sandbox);
        });

        expect(isGuest()).toBe(false);
        expect(getGuestSandbox()).toBeNull();
    });

    it("with no identity is no session", async () => {
        await storeEdited((session) => {
            session.identity = undefined;
        });

        expect(isGuest()).toBe(false);
    });

    it("that is not JSON is no session, and a new start replaces it", async () => {
        stored.set(KEY, "{broken");
        expect(isGuest()).toBe(false);

        await startGuestSession();

        expect(isGuest()).toBe(true);
    });

    it("from before Comments and Saved filters reads them as empty", async () => {
        await storeEdited(({ sandbox }) => {
            const old = sandbox as Partial<GuestSandbox>;
            delete old.comments;
            delete old.savedFilters;
        });

        expect(getGuestSandbox()).toMatchObject({
            comments: [],
            savedFilters: [],
        });
    });

    it("from before Task types v2 reads a feature as a story", async () => {
        await storeEdited(({ sandbox }) => {
            sandbox.tasks[0]!.type = "feature" as never;
        });

        expect(getGuestSandbox()?.tasks[0]?.type).toBe("story");
    });

    it("from before Task numbers counts on from the highest key of each Project", async () => {
        await storeEdited(({ sandbox }) => {
            const [first, second] = sandbox.tasks;
            sandbox.tasks = [
                { ...first!, key: "BUG-41", projectId: "one" },
                { ...second!, key: "TASK-7", projectId: "one" },
                { ...second!, key: "EPIC-3", projectId: "two" },
            ];
            delete sandbox.lastTaskNumbers;
        });

        expect(getGuestSandbox()?.lastTaskNumbers).toEqual({ one: 41, two: 3 });
    });

    it("is not changed by edits to a sandbox that was read", async () => {
        await startGuestSession();

        getGuestSandbox()!.teams[0]!.name = "Edited";

        expect(getGuestSandbox()!.teams[0]!.name).not.toBe("Edited");
    });

    it("reads back a write", async () => {
        await startGuestSession();

        updateGuestSandbox((sandbox) => {
            sandbox.teams[0]!.name = "Renamed";
        });

        expect(getGuestSandbox()!.teams[0]!.name).toBe("Renamed");
    });
});
