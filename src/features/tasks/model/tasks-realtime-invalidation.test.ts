import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { BoardTasksCache, Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";

import { invalidateTasksSlice } from "./board-query-cache";
import { createTasksRealtimeInvalidationController } from "./tasks-realtime-invalidation";

const noopCancel = () => {};

function harness(options: {
    applyChanges?: (
        changes: string[],
        signal: AbortSignal
    ) => Promise<unknown> | void;
    invalidate: () => Promise<unknown> | void;
    pendingMoveCount?: () => number;
}) {
    let clock = 0;
    const timers: Array<{
        at: number;
        callback: () => void;
        id: number;
    }> = [];
    let nextId = 0;
    const controller = createTasksRealtimeInvalidationController<string>({
        applyChanges: options.applyChanges ?? (() => {}),
        debounceMs: 250,
        invalidate: options.invalidate,
        maxWaitMs: 1000,
        now: () => clock,
        pendingMoveCount: options.pendingMoveCount ?? (() => 0),
        schedule: (callback, ms) => {
            const id = nextId++;
            timers.push({ at: clock + ms, callback, id });
            return () => {
                const index = timers.findIndex((t) => t.id === id);
                if (index !== -1) timers.splice(index, 1);
            };
        },
    });
    const advance = (ms: number) => {
        clock += ms;
        for (const timer of timers.filter((t) => t.at <= clock)) {
            timers.splice(timers.indexOf(timer), 1);
            timer.callback();
        }
    };
    return { advance, controller, timers };
}

describe("createTasksRealtimeInvalidationController", () => {
    it("does not invalidate while a move is pending; flushes once after settle", () => {
        const invalidate = vi.fn();
        const pendingMoveCount = 1;
        const scheduled: Array<{ callback: () => void; ms: number }> = [];

        const controller = createTasksRealtimeInvalidationController({
            applyChanges: () => {},
            debounceMs: 50,
            invalidate,
            pendingMoveCount: () => pendingMoveCount,
            schedule: (callback, ms) => {
                scheduled.push({ callback, ms });
                return () => {
                    const index = scheduled.findIndex(
                        (entry) => entry.callback === callback
                    );
                    if (index !== -1) scheduled.splice(index, 1);
                };
            },
        });

        // Realtime echo of our own write while mutation still running side effects
        controller.requestInvalidation();
        controller.requestInvalidation();
        expect(invalidate).not.toHaveBeenCalled();
        expect(scheduled).toHaveLength(0);

        // onSettled: this mutation is still counted as pending (TanStack).
        controller.onMoveSettled();
        expect(invalidate).not.toHaveBeenCalled();
        expect(scheduled).toHaveLength(1);

        scheduled[0]?.callback();
        expect(invalidate).toHaveBeenCalledTimes(1);
        controller.dispose();
    });

    it("coalesces burst Realtime + settle into one debounced invalidate", () => {
        const invalidate = vi.fn();
        const scheduled: Array<{ callback: () => void }> = [];

        const controller = createTasksRealtimeInvalidationController({
            applyChanges: () => {},
            debounceMs: 50,
            invalidate,
            pendingMoveCount: () => 0,
            schedule: (callback) => {
                scheduled.length = 0;
                scheduled.push({ callback });
                return () => {
                    scheduled.length = 0;
                };
            },
        });

        controller.requestInvalidation();
        controller.requestInvalidation();
        controller.onMoveSettled();
        expect(invalidate).not.toHaveBeenCalled();
        expect(scheduled).toHaveLength(1);

        scheduled[0]?.callback();
        expect(invalidate).toHaveBeenCalledTimes(1);
        controller.dispose();
    });

    it("defers settle flush when another move is still pending", () => {
        const invalidate = vi.fn();
        let pendingMoveCount = 2;
        const scheduled: Array<{ callback: () => void }> = [];

        const controller = createTasksRealtimeInvalidationController({
            applyChanges: () => {},
            debounceMs: 10,
            invalidate,
            pendingMoveCount: () => pendingMoveCount,
            schedule: (callback) => {
                scheduled.push({ callback });
                return noopCancel;
            },
        });

        controller.requestInvalidation();
        controller.onMoveSettled(); // first of two overlapping moves
        expect(invalidate).not.toHaveBeenCalled();
        expect(scheduled).toHaveLength(0);

        pendingMoveCount = 1; // only the settling mutation remains
        controller.onMoveSettled();
        expect(scheduled).toHaveLength(1);
        scheduled[0]?.callback();
        expect(invalidate).toHaveBeenCalledTimes(1);
        controller.dispose();
    });

    describe("refetch pacing", () => {
        it("merges a local write and its Realtime echo into one refetch", () => {
            const invalidate = vi.fn();
            const { advance, controller } = harness({ invalidate });

            controller.requestInvalidation(); // mutation onSettled
            advance(120);
            controller.requestInvalidation(); // Realtime echo
            advance(249);
            expect(invalidate).not.toHaveBeenCalled();

            advance(1);
            expect(invalidate).toHaveBeenCalledOnce();
        });

        it("refetches by maxWait under a continuous stream of events", () => {
            const invalidate = vi.fn();
            const { advance, controller } = harness({ invalidate });

            for (let elapsed = 0; elapsed < 1000; elapsed += 100) {
                controller.requestInvalidation();
                advance(100);
            }

            expect(invalidate).toHaveBeenCalledOnce();
        });

        it("waits for an in-flight refetch instead of cancelling it, then runs once more", async () => {
            let finish!: () => void;
            const invalidate = vi.fn(
                () =>
                    new Promise<void>((resolve) => {
                        finish = resolve;
                    })
            );
            const { advance, controller } = harness({ invalidate });

            controller.requestInvalidation();
            advance(250);
            expect(invalidate).toHaveBeenCalledTimes(1);

            controller.requestInvalidation();
            controller.requestInvalidation();
            advance(250);
            expect(invalidate).toHaveBeenCalledTimes(1); // still in flight

            finish();
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
            advance(250);
            expect(invalidate).toHaveBeenCalledTimes(2);
        });

        it("flushes a waiting refresh on dispose so leaving the Board keeps it", () => {
            const invalidate = vi.fn();
            const { controller, timers } = harness({ invalidate });

            controller.requestInvalidation();
            controller.dispose();

            expect(invalidate).toHaveBeenCalledOnce();
            expect(timers).toHaveLength(0);
        });

        it("does nothing on dispose when no refresh is waiting", () => {
            const invalidate = vi.fn();
            const { controller } = harness({ invalidate });

            controller.dispose();

            expect(invalidate).not.toHaveBeenCalled();
        });
    });

    describe("during a drag", () => {
        it("keeps a Realtime event from overwriting the drag preview until the drop", async () => {
            const projectId = "proj_1";
            const boardKey = taskKeys.board(projectId, "board_1");
            const server = [boardTask("a"), boardTask("b")];
            const queryClient = new QueryClient();
            const observer = new QueryObserver(queryClient, {
                queryFn: () =>
                    Promise.resolve(
                        tasksCache(server.map((item) => ({ ...item })))
                    ),
                queryKey: boardKey,
            });
            const unsubscribe = observer.subscribe(() => {});
            const read = (id: string) =>
                queryClient
                    .getQueryData<BoardTasksCache>(boardKey)
                    ?.tasks.find((item) => item.id === id);
            await vi.waitFor(() => expect(read("a")).toBeDefined());
            const { advance, controller } = harness({
                invalidate: () => invalidateTasksSlice(queryClient, projectId),
            });

            const release = controller.holdForDrag();
            // The drag preview: Task a over the Done column.
            queryClient.setQueryData<BoardTasksCache>(boardKey, (current) =>
                tasksCache(
                    current!.tasks.map((item) =>
                        item.id === "a" ? { ...item, status: "done" } : item
                    )
                )
            );
            // A colleague renames Task b meanwhile.
            server[1] = { ...server[1]!, title: "Renamed by a colleague" };
            controller.requestInvalidation();
            advance(1000);
            await settle();

            expect(read("a")?.status).toBe("done");
            expect(read("b")?.title).toBe("Title b");

            release();
            advance(250);
            await vi.waitFor(() =>
                expect(read("b")?.title).toBe("Renamed by a colleague")
            );
            unsubscribe();
            controller.dispose();
        });

        it("holds a refresh that was already waiting when the drag started", () => {
            const invalidate = vi.fn();
            const { advance, controller } = harness({ invalidate });

            controller.requestInvalidation();
            const release = controller.holdForDrag();
            advance(1000);
            expect(invalidate).not.toHaveBeenCalled();

            release();
            advance(250);
            expect(invalidate).toHaveBeenCalledOnce();
        });

        it("reruns a refetch the drag cancelled at its start", async () => {
            let cancelled!: () => void;
            const invalidate = vi.fn(
                () =>
                    new Promise<void>((_resolve, reject) => {
                        cancelled = () => reject(new Error("cancelled"));
                    })
            );
            const { advance, controller } = harness({ invalidate });

            controller.requestInvalidation();
            advance(250);
            expect(invalidate).toHaveBeenCalledOnce();

            // The drag cancels the Board's fetch, then holds refreshes.
            const release = controller.holdForDrag();
            cancelled();
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
            advance(1000);
            expect(invalidate).toHaveBeenCalledOnce();

            release();
            advance(250);
            expect(invalidate).toHaveBeenCalledTimes(2);
        });

        it("refreshes nothing after a drag no event came in during", () => {
            const invalidate = vi.fn();
            const { advance, controller } = harness({ invalidate });

            controller.holdForDrag()();
            advance(1000);

            expect(invalidate).not.toHaveBeenCalled();
        });

        it("leaves the refresh to the drop's move when it is still saving", () => {
            const invalidate = vi.fn();
            let pendingMoves = 0;
            const { advance, controller } = harness({
                invalidate,
                pendingMoveCount: () => pendingMoves,
            });

            const release = controller.holdForDrag();
            controller.requestInvalidation();
            pendingMoves = 1; // the drop's move mutation started
            release();
            advance(1000);
            expect(invalidate).not.toHaveBeenCalled();

            controller.onMoveSettled();
            advance(250);
            expect(invalidate).toHaveBeenCalledOnce();
        });

        it("holds the refresh of an earlier drop that settles during the next drag", () => {
            const invalidate = vi.fn();
            const { advance, controller } = harness({ invalidate });

            const release = controller.holdForDrag();
            controller.onMoveSettled();
            advance(1000);
            expect(invalidate).not.toHaveBeenCalled();

            release();
            advance(250);
            expect(invalidate).toHaveBeenCalledOnce();
        });

        it("releasing twice does not end another drag's hold", () => {
            const invalidate = vi.fn();
            const { advance, controller } = harness({ invalidate });

            const first = controller.holdForDrag();
            const second = controller.holdForDrag();
            first();
            first();
            controller.requestInvalidation();
            advance(1000);
            expect(invalidate).not.toHaveBeenCalled();

            second();
            advance(250);
            expect(invalidate).toHaveBeenCalledOnce();
        });

        it("runs a held refresh when the Board is left mid-drag", () => {
            const invalidate = vi.fn();
            const { controller } = harness({ invalidate });

            controller.holdForDrag();
            controller.requestInvalidation();
            controller.dispose();

            expect(invalidate).toHaveBeenCalledOnce();
        });
    });

    describe("Realtime events (#427)", () => {
        it("applies a burst of events in one run, with no full refetch", () => {
            const invalidate = vi.fn();
            const applyChanges = vi.fn();
            const { advance, controller } = harness({
                applyChanges,
                invalidate,
            });

            controller.requestChanges(["a"]);
            advance(100);
            controller.requestChanges(["b", "c"]);
            advance(250);

            expect(applyChanges).toHaveBeenCalledOnce();
            expect(applyChanges.mock.calls[0]?.[0]).toEqual(["a", "b", "c"]);
            expect(invalidate).not.toHaveBeenCalled();
        });

        it("lets a full refresh asked for meanwhile take the events in", () => {
            const invalidate = vi.fn();
            const applyChanges = vi.fn();
            const { advance, controller } = harness({
                applyChanges,
                invalidate,
            });

            controller.requestChanges(["a"]);
            controller.requestInvalidation();
            advance(250);

            expect(invalidate).toHaveBeenCalledOnce();
            expect(applyChanges).not.toHaveBeenCalled();
        });

        it("applies events that came in mid-run once that run is over", async () => {
            let finish!: () => void;
            const applyChanges = vi.fn<(changes: string[]) => Promise<void>>(
                () => new Promise<void>((resolve) => (finish = resolve))
            );
            const { advance, controller } = harness({
                applyChanges,
                invalidate: vi.fn(),
            });

            controller.requestChanges(["a"]);
            advance(250);
            controller.requestChanges(["b"]);
            advance(250);
            expect(applyChanges).toHaveBeenCalledOnce();

            finish();
            await settle();
            advance(250);
            expect(applyChanges).toHaveBeenCalledTimes(2);
            expect(applyChanges.mock.calls[1]?.[0]).toEqual(["b"]);
        });

        it("holds events during a drag and redoes a run the drag cut short", async () => {
            const signals: AbortSignal[] = [];
            const applyChanges = vi.fn(
                (_changes: string[], signal: AbortSignal) => {
                    signals.push(signal);
                    return new Promise<void>(() => {});
                }
            );
            const { advance, controller } = harness({
                applyChanges,
                invalidate: vi.fn(),
            });

            controller.requestChanges(["a"]);
            advance(250);
            const release = controller.holdForDrag();
            // Its answer predates the drag: it must not land on the preview.
            expect(signals[0]?.aborted).toBe(true);

            controller.requestChanges(["b"]);
            advance(1000);
            expect(applyChanges).toHaveBeenCalledOnce();

            release();
            advance(250);
            expect(applyChanges).toHaveBeenCalledTimes(2);
            expect(applyChanges.mock.calls[1]?.[0]).toEqual(["a", "b"]);
        });

        it("refetches the whole slice once when reading the changed Tasks fails", async () => {
            const invalidate = vi.fn();
            const applyChanges = vi.fn(() =>
                Promise.reject(new Error("network"))
            );
            const { advance, controller } = harness({
                applyChanges,
                invalidate,
            });

            controller.requestChanges(["a"]);
            advance(250);
            await settle();
            advance(250);

            expect(invalidate).toHaveBeenCalledOnce();
            expect(applyChanges).toHaveBeenCalledOnce();
        });

        it("applies waiting events when the Board is left", () => {
            const applyChanges = vi.fn();
            const { controller } = harness({
                applyChanges,
                invalidate: vi.fn(),
            });

            controller.requestChanges(["a"]);
            controller.dispose();

            expect(applyChanges).toHaveBeenCalledOnce();
        });
    });
});

function boardTask(id: string): Task {
    return {
        boardId: "board_1",
        createdAt: "2026-01-01T00:00:00.000Z",
        id,
        key: id.toUpperCase(),
        status: "todo",
        title: `Title ${id}`,
        type: "task",
    };
}

/** Let a refetch that was (wrongly) started resolve and land. */
async function settle() {
    for (let index = 0; index < 10; index += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

function tasksCache(tasks: Task[]): BoardTasksCache {
    return {
        taskPositions: new Map(tasks.map((item, index) => [item.id, index])),
        tasks,
    };
}
