import {
    onlineManager,
    QueryClient,
    QueryObserver,
} from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type BoardColumn, boardKeys } from "@/features/boards";

import { loadMoveTargetColumns } from "./load-move-target-columns";

const OPEN: BoardColumn = { id: "bugs-open", isDone: false, name: "Open" };

function failingProvider() {
    return {
        fetchBoardColumns: vi.fn(async (): Promise<BoardColumn[]> => {
            throw new Error("columns request failed");
        }),
    };
}

/** How `promise` stands 20 ms from now: settled, or still pending. */
async function settledState(promise: Promise<unknown>) {
    const pending = Symbol("pending");
    const outcome = await Promise.race([
        promise.then(
            () => "fulfilled",
            () => "rejected"
        ),
        new Promise((resolve) => setTimeout(() => resolve(pending), 20)),
    ]);
    return outcome === pending ? "pending" : outcome;
}

afterEach(() => {
    onlineManager.setOnline(true);
});

describe("loadMoveTargetColumns", () => {
    it("fails at once when the columns request fails while offline", async () => {
        onlineManager.setOnline(false);
        const provider = failingProvider();

        const load = loadMoveTargetColumns(
            new QueryClient(),
            provider,
            "project-1",
            "bugs"
        );

        expect(await settledState(load)).toBe("rejected");
        expect(provider.fetchBoardColumns).toHaveBeenCalledExactlyOnceWith(
            "bugs"
        );
    });

    it("fails at once while a watched columns request of that Board is still in flight", async () => {
        const queryClient = new QueryClient();
        const watcher = new QueryObserver(queryClient, {
            queryFn: () => new Promise<BoardColumn[]>(() => {}),
            queryKey: boardKeys.columns("project-1", "bugs"),
        });
        const unsubscribe = watcher.subscribe(() => {});

        const load = loadMoveTargetColumns(
            queryClient,
            failingProvider(),
            "project-1",
            "bugs"
        );

        expect(await settledState(load)).toBe("rejected");
        unsubscribe();
    });

    it("stores the loaded columns under the target Board's columns key", async () => {
        const queryClient = new QueryClient();
        const provider = { fetchBoardColumns: vi.fn(async () => [OPEN]) };

        const columns = await loadMoveTargetColumns(
            queryClient,
            provider,
            "project-1",
            "bugs"
        );

        expect(columns).toEqual([OPEN]);
        expect(
            queryClient.getQueryData(boardKeys.columns("project-1", "bugs"))
        ).toEqual([OPEN]);
    });

    it("leaves the target Board's columns uncached when it has none", async () => {
        const queryClient = new QueryClient();
        const provider = { fetchBoardColumns: vi.fn(async () => []) };

        const columns = await loadMoveTargetColumns(
            queryClient,
            provider,
            "project-1",
            "bugs"
        );

        expect(columns).toEqual([]);
        expect(
            queryClient.getQueryData(boardKeys.columns("project-1", "bugs"))
        ).toBeUndefined();
    });
});
