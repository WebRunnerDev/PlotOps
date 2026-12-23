import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    GUEST_DEMO_BOARD_ID,
    GUEST_DEMO_PROJECT_ID,
} from "../lib/guest-demo-ids";
import { isGuest, leaveGuestSession } from "../lib/guest-session";
import { useStartGuestDemo } from "./use-start-guest-demo";

const seed = vi.hoisted(() => ({
    /** When set, the seed download fails with it. */
    error: undefined as Error | undefined,
    /** When set, the seed download waits on it instead of loading. */
    gate: undefined as Promise<void> | undefined,
}));

const navigate = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigate,
}));

vi.mock("../lib/load-guest-demo-seed", async (importOriginal) => {
    const original =
        await importOriginal<typeof import("../lib/load-guest-demo-seed")>();
    return {
        ...original,
        loadGuestDemoSeed: async () => {
            if (seed.error) throw seed.error;
            await seed.gate;
            return original.loadGuestDemoSeed();
        },
    };
});

const PENDING_INVITE_KEY = "plotops_pending_invite";

/** Holds the seed download until the returned release is called. */
function holdSeed(): () => void {
    const release = { resolve: noop };
    seed.gate = new Promise<void>((resolve) => {
        release.resolve = resolve;
    });
    return () => {
        release.resolve();
    };
}

function noop() {}

beforeEach(() => {
    seed.gate = undefined;
    seed.error = undefined;
    navigate.mockClear();
    leaveGuestSession();
    sessionStorage.clear();
});

afterEach(() => {
    leaveGuestSession();
});

describe("useStartGuestDemo", () => {
    it("starts a Guest Session and opens the demo Board", async () => {
        const { result } = renderHook(() => useStartGuestDemo());

        let outcome: string | undefined;
        await act(async () => {
            outcome = await result.current.start();
        });

        expect(outcome).toBe("started");
        expect(result.current.failure).toBeUndefined();
        expect(isGuest()).toBe(true);
        expect(navigate).toHaveBeenCalledWith({
            params: {
                boardId: GUEST_DEMO_BOARD_ID,
                projectId: GUEST_DEMO_PROJECT_ID,
            },
            to: "/projects/$projectId/boards/$boardId",
        });
    });

    it("drops a pending invite when the demo starts", async () => {
        sessionStorage.setItem(PENDING_INVITE_KEY, "token-1");
        const { result } = renderHook(() => useStartGuestDemo());

        await act(async () => {
            await result.current.start();
        });

        expect(sessionStorage.getItem(PENDING_INVITE_KEY)).toBeNull();
    });

    it("shows loading while the demo opens", async () => {
        const release = holdSeed();
        const { result } = renderHook(() => useStartGuestDemo());

        let started: Promise<unknown> = Promise.resolve();
        act(() => {
            started = result.current.start();
        });

        expect(result.current.loading).toBe(true);
        await act(async () => {
            release();
            await started;
        });
    });

    it("reports a demo that could not be downloaded and stops loading", async () => {
        seed.error = new Error(
            "Failed to fetch dynamically imported module: /assets/seed.js"
        );
        const { result } = renderHook(() => useStartGuestDemo());

        let outcome: string | undefined;
        await act(async () => {
            outcome = await result.current.start();
        });

        expect(outcome).toBe("chunk-load-failed");
        expect(result.current.failure).toBe("chunk-load-failed");
        expect(result.current.loading).toBe(false);
        expect(isGuest()).toBe(false);
    });

    it("reports any other failure as failed", async () => {
        seed.error = new Error("boom");
        const { result } = renderHook(() => useStartGuestDemo());

        let outcome: string | undefined;
        await act(async () => {
            outcome = await result.current.start();
        });

        expect(outcome).toBe("failed");
        expect(result.current.failure).toBe("failed");
        expect(result.current.loading).toBe(false);
    });

    it("clears the last failure when the demo is started again", async () => {
        seed.error = new Error("boom");
        const { result } = renderHook(() => useStartGuestDemo());
        await act(async () => {
            await result.current.start();
        });
        expect(result.current.failure).toBe("failed");
        const release = holdSeed();
        seed.error = undefined;

        let started: Promise<unknown> = Promise.resolve();
        act(() => {
            started = result.current.start();
        });

        expect(result.current.failure).toBeUndefined();
        await act(async () => {
            release();
            await started;
        });
    });

    it("reports a Board that could not be opened as failed", async () => {
        navigate.mockRejectedValueOnce(new Error("navigation failed"));
        const { result } = renderHook(() => useStartGuestDemo());

        let outcome: string | undefined;
        await act(async () => {
            outcome = await result.current.start();
        });

        expect(outcome).toBe("failed");
        expect(result.current.failure).toBe("failed");
        expect(result.current.loading).toBe(false);
    });

    it("gives up a demo still loading when the page goes away", async () => {
        const release = holdSeed();
        const { result, unmount } = renderHook(() => useStartGuestDemo());

        let started: Promise<string> = Promise.resolve("");
        act(() => {
            started = result.current.start();
        });
        unmount();
        release();

        await expect(started).resolves.toBe("cancelled");
        expect(isGuest()).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
    });
});
