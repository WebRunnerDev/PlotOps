export type CreateTasksRealtimeInvalidationControllerOptions<Change> = {
    /**
     * Apply Realtime events to the Tasks caches (#427): patch them, or read
     * again only the Tasks the events name. Write nothing once `signal` is
     * aborted: a drag started, and the run is redone after it.
     */
    applyChanges: (
        changes: Change[],
        signal: AbortSignal
    ) => Promise<unknown> | void;
    debounceMs?: number;
    /**
     * Refetch the whole Tasks slice. Return the refetch promise so the
     * controller can hold later requests until it settles instead of
     * cancelling it.
     */
    invalidate: () => Promise<unknown> | void;
    /** Upper bound on how long a steady stream of requests can defer a refetch. */
    maxWaitMs?: number;
    now?: () => number;
    /**
     * How many local board-task move mutations are currently `pending`
     * (TanStack `isMutating`). Includes the mutation whose `onSettled` is
     * running.
     */
    pendingMoveCount: () => number;
    schedule?: (callback: () => void, ms: number) => () => void;
};

/**
 * One refresh path for the Tasks slice of a Project: Realtime events and local
 * mutations both request a refresh here.
 *
 * - Two kinds of refresh: a local write asks for the whole slice
 *   (`requestInvalidation`); a Realtime event names its row
 *   (`requestChanges`) and costs at most a read of the Tasks it names
 *   (#427). A whole-slice refresh waiting with events takes them in.
 * - Coalesces: a local write and its Realtime echo (and bursts such as a
 *   multi-select move or an MCP agent editing many Tasks) become one run.
 *   `maxWaitMs` keeps a continuous stream from starving the board.
 * - Never cancels: TanStack `invalidateQueries` cancels an in-flight refetch
 *   and starts over, so back-to-back requests used to restart the full board
 *   query repeatedly. A request that lands mid-flight runs once after it.
 * - Move gating: a drag-drop does not refetch twice during the drop animation
 *   (optimistic UI already shows the final placement; a second layout pass
 *   re-triggers sortable CSS transitions and looks like a duplicated move).
 * - Drag hold: while a drag on the Board is under way the Board shows its preview,
 *   which a refresh would overwrite (#424). Requests then wait and run as one
 *   refresh after the drop or cancel.
 *
 * Note: TanStack Query still counts the settling mutation as `pending` inside
 * `onSettled` (status flips to success/error only after that callback). Use
 * `pendingMoveCount > 1` there, not `> 0`.
 */
export type TasksRealtimeInvalidationController<Change = unknown> = {
    /** Stop the controller; a refresh still waiting (or held) runs now. */
    dispose: () => void;
    /**
     * Call when a drag starts. Until the returned release is called no
     * refresh runs; one asked for meanwhile (or already waiting, or in
     * flight: the drag cancels it) runs after the release, unless a move is saving: its settle refreshes anyway.
     * Release after the drop's move mutation started.
     */
    holdForDrag: () => () => void;
    /** Call when a local move mutation settles (success or error). */
    onMoveSettled: () => void;
    /** Call from Supabase `postgres_changes`, with what the events changed. */
    requestChanges: (changes: readonly Change[]) => void;
    /** Call from local mutations: refetch the whole Tasks slice. */
    requestInvalidation: () => void;
};

/** What one run does: the whole slice, or the events gathered. */
type Work<Change> = { changes: Change[]; full: boolean };

const DEFAULT_DEBOUNCE_MS = 250;
const DEFAULT_MAX_WAIT_MS = 1000;

export function createTasksRealtimeInvalidationController<Change>(
    options: CreateTasksRealtimeInvalidationControllerOptions<Change>
): TasksRealtimeInvalidationController<Change> {
    const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    const maxWaitMs = Math.max(
        debounceMs,
        options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS
    );
    const now = options.now ?? (() => Date.now());
    const schedule =
        options.schedule ??
        ((callback, ms) => {
            const id = globalThis.setTimeout(callback, ms);
            return () => globalThis.clearTimeout(id);
        });

    let cancelScheduled: (() => void) | undefined;
    /** When the oldest request still waiting on the timer arrived. */
    let firstRequestAt: number | undefined;
    /** The run in flight, and how to tell it its answer came too late. */
    let inFlight: undefined | { abort: AbortController; work: Work<Change> };
    let rerunAfterFlight = false;
    let disposed = false;
    /** Drags under way: no refresh runs while there is one. */
    let dragHolds = 0;
    /** A refresh was asked for while a drag held it. */
    let heldRefresh = false;
    /** Requests not run yet. */
    let pending: Work<Change> = { changes: [], full: false };

    const hasPending = () => pending.full || pending.changes.length > 0;

    const clearScheduled = () => {
        cancelScheduled?.();
        cancelScheduled = undefined;
    };

    /** Start one run of `work`; its promise, if any, marks it in flight. */
    const start = (work: Work<Change>) => {
        const abort = new AbortController();
        const result = work.full
            ? options.invalidate()
            : options.applyChanges(work.changes, abort.signal);
        if (!result) return;

        const flight = { abort, work };
        inFlight = flight;
        void Promise.resolve(result)
            .catch(() => {
                // A failed read of the changed Tasks leaves them stale:
                // fall back to the whole slice once.
                if (work.full || inFlight !== flight) return;
                pending.full = true;
                rerunAfterFlight = true;
            })
            .finally(() => {
                // A run a drag cut short is no longer the one in flight.
                if (inFlight !== flight) return;
                inFlight = undefined;
                if (!rerunAfterFlight) return;
                rerunAfterFlight = false;
                if (disposed) {
                    runPending();
                    return;
                }
                scheduleRun();
            });
    };

    const runPending = () => {
        if (!hasPending()) return;
        const work = pending;
        pending = { changes: [], full: false };
        start(work.full ? { changes: [], full: true } : work);
    };

    const runWhenIdle = () => {
        clearScheduled();
        firstRequestAt = undefined;

        if (inFlight) {
            rerunAfterFlight = true;
            return;
        }
        runPending();
    };

    const scheduleRun = () => {
        if (dragHolds > 0) {
            heldRefresh = true;
            return;
        }
        const requestedAt = now();
        firstRequestAt ??= requestedAt;
        const remaining = maxWaitMs - (requestedAt - firstRequestAt);
        clearScheduled();
        cancelScheduled = schedule(
            runWhenIdle,
            Math.max(0, Math.min(debounceMs, remaining))
        );
    };

    /** Put a run back in the queue, ahead of what came in since. */
    const requeue = (work: Work<Change>) => {
        pending = {
            changes: [...work.changes, ...pending.changes],
            full: work.full || pending.full,
        };
    };

    return {
        dispose: () => {
            if (disposed) return;
            disposed = true;
            // Leaving the Board must not drop a refresh a mutation asked for.
            const hadPending = cancelScheduled !== undefined || heldRefresh;
            clearScheduled();
            firstRequestAt = undefined;
            dragHolds = 0;
            heldRefresh = false;
            if (!hadPending) return;
            if (inFlight) {
                rerunAfterFlight = true;
                return;
            }
            runPending();
        },
        holdForDrag: () => {
            if (disposed) return () => {};
            dragHolds += 1;
            if (cancelScheduled || inFlight) {
                // A refresh waiting on its timer would land mid-drag; one in
                // flight is cancelled by the drag (its answer predates it).
                // Either runs after the release.
                clearScheduled();
                firstRequestAt = undefined;
                heldRefresh = true;
                if (inFlight) {
                    // Its answer must not land on the preview: it runs
                    // again after the release, with what came in since.
                    inFlight.abort.abort();
                    requeue(inFlight.work);
                    inFlight = undefined;
                    rerunAfterFlight = false;
                }
            }
            let released = false;
            return () => {
                if (released || disposed) return;
                released = true;
                dragHolds -= 1;
                if (dragHolds > 0 || !heldRefresh) return;
                heldRefresh = false;
                // The drop's move refreshes when it settles.
                if (options.pendingMoveCount() > 0) {
                    pending.full = true;
                    return;
                }
                scheduleRun();
            };
        },
        onMoveSettled: () => {
            pending.full = true;
            // Still counted as pending during onSettled; >1 means others remain.
            if (options.pendingMoveCount() > 1) {
                return;
            }
            scheduleRun();
        },
        requestChanges: (changes) => {
            if (changes.length === 0) return;
            pending.changes.push(...changes);
            if (disposed) {
                runPending();
                return;
            }
            // A local move is saving: its settle refreshes the whole slice.
            if (options.pendingMoveCount() > 0) return;
            scheduleRun();
        },
        requestInvalidation: () => {
            pending.full = true;
            if (disposed) {
                runPending();
                return;
            }
            if (options.pendingMoveCount() > 0) {
                return;
            }
            scheduleRun();
        },
    };
}
