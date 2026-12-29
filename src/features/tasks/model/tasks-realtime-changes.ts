import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { BoardTasksCache, Task, TaskDetails } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { ChangedTask } from "@/features/tasks/api/tasks-api";

import { taskKeys } from "@/entities/task";
import { boardKeys } from "@/features/boards";
import {
    type DatabaseBoardTaskColumns,
    parseTaskColumns,
    parseTaskGitLinkRow,
    withoutTaskGitLink,
    withTaskColumns,
    withTaskGitLink,
} from "@/features/tasks/api/board-mappers";
import {
    byManualOrder,
    byNewestFirst,
    type TaskOrderColumns,
} from "@/features/tasks/lib/task-order";
import { invalidateCrossBoardTasks } from "@/features/tasks/model/board-query-cache";

export type ApplyTaskRealtimeChangesOptions = {
    /** Read Tasks again by id: one request for the whole run. */
    fetchChangedTasks: (taskIds: readonly string[]) => Promise<ChangedTask[]>;
    /** Aborted when a drag starts: then the run writes nothing more. */
    signal: AbortSignal;
};

/**
 * What one Supabase `postgres_changes` event on `tasks` or `task_git_links`
 * says (#427). INSERT and UPDATE carry the whole new row; DELETE only the
 * primary key, since the tables keep the default REPLICA IDENTITY. With
 * that identity a DELETE filtered on `project_id` (as the Board's channel
 * is) never arrives: the DELETE variants only matter if the identity
 * becomes `full`.
 */
export type TaskRealtimeChange =
    | {
          event: "DELETE";
          kind: "git-link";
          linkId: string;
      }
    | {
          event: "DELETE";
          kind: "task";
          taskId: string;
      }
    | {
          event: "INSERT" | "UPDATE";
          kind: "git-link" | "task";
          record: Readonly<Record<string, unknown>>;
      };

/** The payload of a `postgres_changes` event, as far as this module reads it. */
type RealtimePayload = {
    eventType: "DELETE" | "INSERT" | "UPDATE";
    new: Readonly<Record<string, unknown>>;
    old: Readonly<Record<string, unknown>>;
};

/** A Task field, or its position on its Board (kept beside the Task). */
type TaskField = "position" | keyof Task;

/** A Task as it should now be, where its position on its Board. */
type Upsert = { position: number; task: Task };

/** Task fields a move or Sprint planning writes, and nothing else does with them. */
const PLACEMENT_FIELDS = new Set<TaskField>([
    "boardId",
    "position",
    "sprintId",
    "sprintPosition",
    "status",
]);

/** Changes that only reorder: the drawer of the Task shows none of them. */
const ORDER_FIELDS = new Set<TaskField>([
    "position",
    "sprintId",
    "sprintPosition",
]);

/** A Task as a cache holds it: on a Board (with its position) or in a list. */
type CachedTask = { boardId?: string; position?: number; task: Task };

/** What a run writes into each cache. */
type CacheEdit = {
    /** Not archived Tasks read again → the Tasks each one blocks. */
    blocks?: ReadonlyMap<string, readonly string[]>;
    gitLinkChanges: readonly TaskRealtimeChange[];
    goneBlockers: ReadonlySet<string>;
    removals: ReadonlySet<string>;
    upserts: ReadonlyMap<string, Upsert>;
};

/** A Task's events in one run, as far as the run reads them. */
type TaskRun = {
    /** The last event: rows are whole, so it wins. */
    change: TaskRealtimeChange;
    /** The first event, checked against the cache. */
    first: TaskRealtimeChange;
    inserted: boolean;
    /**
     * An UPDATE that repeats the row before it: a write that changed nothing
     * in `tasks`, such as a Labels change (`update_task_details`).
     */
    silentRepeat: boolean;
};

/**
 * Apply Realtime events to the Project's Tasks caches (#427) instead of
 * refetching every Board:
 *
 * - A change of placement only (column, position, Sprint, Board): patched
 *   from the payload, no request. A move between Boards leaves one Board's
 *   cache and joins the other's.
 * - Any other change to a Task a Board shows, or a Task new to this client:
 *   that Task is read again by id (all of a run's Tasks in one request). The
 *   payload has no Labels, people or Git links, and a Labels change arrives
 *   as an UPDATE of an unchanged `tasks` row: such an UPDATE anywhere in a
 *   run gets the Task read, even when a move follows it.
 * - A Task no cache holds: read when a loaded Board or list shows it, or a
 *   cached Subtask names it as Parent. Archived, it stops blocking.
 * - The echo of a Task this client created already shows: patched only.
 * - A Git link event: patched from the payload, no request.
 * - Epics refetch only when a change can move an Epic's rollup.
 * - Drawer details refetch for the changed Task and Tasks linked to it.
 * - Any Task event marks the Project's "does this Board hold Tasks" answers
 *   stale (Board delete dialog): a create, move or delete may change one.
 */
export async function applyTaskRealtimeChanges(
    queryClient: QueryClient,
    projectId: string,
    changes: readonly TaskRealtimeChange[],
    options: ApplyTaskRealtimeChangesOptions
): Promise<void> {
    if (options.signal.aborted) return;
    const caches = readCaches(queryClient, projectId);

    const upserts = new Map<string, Upsert>();
    const removals = new Set<string>();
    const toRead = new Set<string>();
    /** Tasks archived or deleted: no longer anyone's open blocker. */
    const goneBlockers = new Set<string>();
    /** Tasks whose drawer details (or peers' details) may be stale. */
    const detailsIds = new Set<string>();
    const gitLinkChanges: TaskRealtimeChange[] = [];
    let epicsChanged = false;

    for (const [id, run] of lastChangePerTask(changes)) {
        const { change, inserted } = run;
        const cached = caches.lookup(id);
        if (change.event === "DELETE") {
            removals.add(id);
            goneBlockers.add(id);
            detailsIds.add(id);
            epicsChanged ||= cached ? inEpics(cached.task) : true;
            continue;
        }

        const row = parseTaskColumns(change.record);
        if (!row) {
            // Realtime's payload limit dropped a column: read the Task.
            toRead.add(id);
            detailsIds.add(id);
            epicsChanged = true;
            continue;
        }
        const active = row.archived_at === null;
        const onLoadedBoard = active && caches.hasBoard(row.board_id);
        const inLoadedList = caches.hasList(active);

        if (!cached) {
            // A loaded Board may still list it as a blocker: Board queries
            // carry blockers from every Board.
            if (!active) goneBlockers.add(id);
            // A cached Subtask takes its Parent's key and Epic from the read;
            // a blocked one learns whether its blocker went to Done.
            if (
                onLoadedBoard ||
                inLoadedList ||
                caches.namedAsParent(id) ||
                (active && caches.namedAsBlocker(id))
            ) {
                toRead.add(id);
            }
            detailsIds.add(id);
            epicsChanged ||= inserted ? rowInEpics(row) : true;
            continue;
        }

        const patched = withTaskColumns(cached.task, row);
        // An INSERT found cached is this client's own new Task: its create
        // refreshed Epics already (`showCreatedTask`).
        epicsChanged ||= touchesEpics(cached.task, patched);
        if (!active && !cached.task.archivedAt) goneBlockers.add(id);

        const changed = changedFields(cached, row);
        // An earlier event of the run that changed nothing in the row: a
        // Labels change, which a later move would hide.
        const firstRow =
            run.first !== change && run.first.event === "UPDATE"
                ? parseTaskColumns(run.first.record)
                : undefined;
        const silentEarlier =
            run.silentRepeat ||
            (firstRow !== undefined &&
                changedFields(cached, firstRow).size === 0);
        if (
            !isSubsetOf(changed, ORDER_FIELDS) ||
            changed.size === 0 ||
            silentEarlier
        ) {
            detailsIds.add(id);
        }

        const newEmbeds =
            row.assignee_id !== (cached.task.assignee?.id ?? null) ||
            row.author_id !== (cached.task.author?.id ?? null) ||
            row.archived_by !== (cached.task.archivedBy?.id ?? null) ||
            (row.parent_id ?? undefined) !== cached.task.parentId;
        const shownOnBoard = cached.boardId !== undefined || onLoadedBoard;
        const placementOnly =
            changed.size > 0 && isSubsetOf(changed, PLACEMENT_FIELDS);
        // Into or out of a Done column, the Task stops or starts blocking:
        // the read tells which Tasks it blocks now (BUG-299).
        const crossesDone =
            active &&
            (changed.has("status") || changed.has("boardId")) &&
            blockingMayChange(
                caches.columnDone(cached.task.boardId, cached.task.status),
                caches.columnDone(row.board_id, row.status),
                () => caches.namedAsBlocker(id)
            );
        const needsRead =
            crossesDone ||
            (newEmbeds
                ? onLoadedBoard || inLoadedList
                : shownOnBoard &&
                  (silentEarlier || (!inserted && !placementOnly)));

        if (needsRead) {
            toRead.add(id);
        } else {
            upserts.set(id, { position: row.position, task: patched });
        }
    }

    for (const change of changes) {
        if (change.kind !== "git-link") continue;
        if (change.event === "DELETE") {
            gitLinkChanges.push(change);
            continue;
        }
        const link = parseTaskGitLinkRow(change.record);
        if (link) {
            gitLinkChanges.push(change);
            continue;
        }
        const taskId = change.record.task_id;
        if (typeof taskId === "string" && caches.lookup(taskId)) {
            toRead.add(taskId);
        }
    }

    // What the payloads tell: written at once, before any request.
    caches.write({
        gitLinkChanges,
        goneBlockers,
        removals,
        upserts,
    });

    if (toRead.size > 0) {
        const readTasks = await options.fetchChangedTasks([...toRead]);
        if (options.signal.aborted) return;

        const readUpserts = new Map<string, Upsert>();
        const blocks = new Map<string, string[]>();
        const readGone = new Set<string>();
        for (const { blocksTaskIds, position, task } of readTasks) {
            readUpserts.set(task.id, { position, task });
            if (task.archivedAt) {
                readGone.add(task.id);
            } else {
                blocks.set(task.id, blocksTaskIds);
            }
            const before = caches.lookup(task.id)?.task;
            epicsChanged ||= before ? touchesEpics(before, task) : false;
        }
        const missing = new Set(
            [...toRead].filter((id) => !readUpserts.has(id))
        );
        readCaches(queryClient, projectId).write({
            blocks,
            gitLinkChanges: [],
            goneBlockers: new Set([...readGone, ...missing]),
            removals: missing,
            upserts: readUpserts,
        });
    }

    if (epicsChanged) refetchEpics(queryClient, projectId);
    invalidateDetails(queryClient, projectId, detailsIds);
    if (changes.some((change) => change.kind === "task")) {
        void invalidateCrossBoardTasks(queryClient, projectId);
    }
}

/**
 * A Task this client just created, already on its Board's cache (#427): put
 * it in the Project lists, and refresh Epics only when it joins one. So a
 * create costs the RPC and one select, with no refetch of the slice; its
 * Realtime echo then finds it cached and costs no request.
 */
export function showCreatedTask(
    queryClient: QueryClient,
    projectId: string,
    task: Task
) {
    const edit: CacheEdit = {
        gitLinkChanges: [],
        goneBlockers: new Set(),
        removals: new Set(),
        upserts: new Map([[task.id, { position: 0, task }]]),
    };
    for (const includeArchived of [false, true]) {
        queryClient.setQueryData<Task[]>(
            taskKeys.project(projectId, includeArchived),
            (current) => current && editList(current, includeArchived, edit)
        );
    }
    if (inEpics(task)) refetchEpics(queryClient, projectId);
}

/** One `postgres_changes` payload → a {@link TaskRealtimeChange}. */
export function taskRealtimeChange(
    table: "task_git_links" | "tasks",
    payload: RealtimePayload
): TaskRealtimeChange | undefined {
    const kind = table === "tasks" ? "task" : "git-link";
    if (payload.eventType === "DELETE") {
        const id = payload.old.id;
        if (typeof id !== "string") return undefined;
        return kind === "task"
            ? { event: "DELETE", kind, taskId: id }
            : { event: "DELETE", kind, linkId: id };
    }
    return { event: payload.eventType, kind, record: payload.new };
}

/**
 * A move between these columns may change whom the Task blocks: out of
 * Done it may start blocking anyone; into Done it stops blocking the Tasks
 * that show it as a blocker. Columns not loaded count as may.
 */
function blockingMayChange(
    doneBefore: boolean | undefined,
    doneAfter: boolean | undefined,
    shownAsBlocker: () => boolean
): boolean {
    if (doneBefore === undefined || doneAfter === undefined) return true;
    if (doneBefore === doneAfter) return false;
    return doneBefore || shownAsBlocker();
}

/** What `row` changes in a cached Task, its position on its Board included. */
function changedFields(
    cached: CachedTask,
    row: DatabaseBoardTaskColumns
): Set<TaskField> {
    const changed = changedTaskFields(
        cached.task,
        withTaskColumns(cached.task, row)
    );
    if (cached.position !== undefined && cached.position !== row.position) {
        changed.add("position");
    }
    return changed;
}

function changedTaskFields(before: Task, after: Task): Set<TaskField> {
    const keys = new Set([
        ...Object.keys(before),
        ...Object.keys(after),
    ]) as Set<keyof Task>;
    const changed = new Set<TaskField>();
    for (const key of keys) {
        if (!sameValue(before[key], after[key])) {
            changed.add(key);
        }
    }
    return changed;
}

function editBoard(
    current: BoardTasksCache,
    boardId: string,
    edit: CacheEdit
): BoardTasksCache {
    const tasks = [...current.tasks];
    const positions = new Map(current.taskPositions);
    let changed = false;

    const remove = (id: string) => {
        const index = tasks.findIndex((item) => item.id === id);
        if (index === -1) return;
        tasks.splice(index, 1);
        positions.delete(id);
        changed = true;
    };

    for (const id of edit.removals) remove(id);
    for (const [id, { position, task }] of edit.upserts) {
        if (task.boardId !== boardId || task.archivedAt) {
            remove(id);
            continue;
        }
        const index = tasks.findIndex((item) => item.id === id);
        const existing = tasks[index];
        const merged = existing ? mergeTask(existing, task) : task;
        if (
            existing &&
            existing.status === merged.status &&
            positions.get(id) === position
        ) {
            if (merged !== existing) {
                tasks[index] = merged;
                changed = true;
            }
            continue;
        }
        if (existing) tasks.splice(index, 1);
        positions.set(id, position);
        insertOnBoard(tasks, merged, positions);
        changed = true;
    }

    const related = editRelated(tasks, edit);
    if (!changed && related === tasks) return current;
    return { taskPositions: positions, tasks: related };
}

function editList(
    current: Task[],
    includeArchived: boolean,
    edit: CacheEdit
): Task[] {
    const tasks = [...current];
    let changed = false;
    const remove = (id: string) => {
        const index = tasks.findIndex((item) => item.id === id);
        if (index === -1) return;
        tasks.splice(index, 1);
        changed = true;
    };

    for (const id of edit.removals) remove(id);
    for (const [id, { task }] of edit.upserts) {
        if (task.archivedAt && !includeArchived) {
            remove(id);
            continue;
        }
        const index = tasks.findIndex((item) => item.id === id);
        const existing = tasks[index];
        if (!existing) {
            insertNewestFirst(tasks, task);
            changed = true;
            continue;
        }
        const merged = mergeTask(existing, task);
        if (merged === existing) continue;
        tasks[index] = merged;
        changed = true;
    }

    const related = editRelated(tasks, edit);
    if (!changed && related === tasks) return current;
    return related;
}

/**
 * What the changed Tasks mean for the others: Git links, open blockers, and
 * a Parent's key and Epic on its Subtasks. The same array when none change.
 */
function editRelated(tasks: Task[], edit: CacheEdit): Task[] {
    const parents = new Map<string, Task>();
    for (const { task } of edit.upserts.values()) parents.set(task.id, task);
    const blockersOf = new Map<string, string[]>();
    for (const [blockerId, targets] of edit.blocks ?? []) {
        for (const target of targets) {
            blockersOf.set(target, [
                ...(blockersOf.get(target) ?? []),
                blockerId,
            ]);
        }
    }

    let edited = tasks;
    for (const [index, task] of tasks.entries()) {
        let next = task;
        for (const change of edit.gitLinkChanges) {
            next = withGitLinkChange(next, change);
        }
        const blockerIds = nextBlockerIds(next, edit, blockersOf);
        if (blockerIds) {
            next = {
                ...next,
                blockerIds: blockerIds.length > 0 ? blockerIds : undefined,
                hasOpenBlocker: blockerIds.length > 0,
            };
        }
        const parent = next.parentId ? parents.get(next.parentId) : undefined;
        if (
            parent &&
            (next.parentKey !== parent.key ||
                next.parentEpicId !== parent.epicId)
        ) {
            next = {
                ...next,
                parentEpicId: parent.epicId,
                parentKey: parent.key,
            };
        }
        if (next === task) continue;
        if (edited === tasks) edited = [...tasks];
        edited[index] = next;
    }
    return edited;
}

function inEpics(task: Task): boolean {
    return (
        task.type === "epic" ||
        task.epicId !== undefined ||
        task.parentEpicId !== undefined
    );
}

/** Project list order: the newest Task first, then by id. */
function insertNewestFirst(tasks: Task[], task: Task) {
    const columns = orderColumns(task);
    const index = tasks.findIndex(
        (item) => byNewestFirst(columns, orderColumns(item)) < 0
    );
    tasks.splice(index === -1 ? tasks.length : index, 0, task);
}

/**
 * Put `task` into a Board's list: after the Tasks of its column that come
 * before it, so each column keeps Manual order.
 */
function insertOnBoard(
    tasks: Task[],
    task: Task,
    positions: ReadonlyMap<string, number>
) {
    const columns = orderColumns(task, positions);
    let lastBefore = -1;
    for (const [index, item] of tasks.entries()) {
        if (item.status !== task.status) continue;
        if (byManualOrder(orderColumns(item, positions), columns) > 0) {
            // eslint-disable-next-line unicorn/no-loop-iterable-mutation -- returns at once
            tasks.splice(index, 0, task);
            return;
        }
        lastBefore = index;
    }
    tasks.splice(lastBefore === -1 ? tasks.length : lastBefore + 1, 0, task);
}

function invalidateDetails(
    queryClient: QueryClient,
    projectId: string,
    taskIds: ReadonlySet<string>
) {
    if (taskIds.size === 0) return;
    const entries = queryClient.getQueriesData<null | TaskDetails>({
        queryKey: taskKeys.detailsAll(projectId),
    });
    for (const [queryKey, details] of entries) {
        const own = taskIds.has(String(queryKey[3]));
        const linked = details?.relatedTasks?.some((peer) =>
            taskIds.has(peer.otherId)
        );
        if (!own && !linked) continue;
        void queryClient.invalidateQueries({ exact: true, queryKey });
    }
}

function isSubsetOf<T>(values: ReadonlySet<T>, of: ReadonlySet<T>) {
    for (const value of values) {
        if (!of.has(value)) return false;
    }
    return true;
}

/** Each Task's events of a run, in the order its Tasks first changed last. */
function lastChangePerTask(changes: readonly TaskRealtimeChange[]) {
    const byTask = new Map<string, TaskRun>();
    for (const change of changes) {
        if (change.kind !== "task") continue;
        const id = change.event === "DELETE" ? change.taskId : change.record.id;
        if (typeof id !== "string") continue;
        const before = byTask.get(id);
        byTask.delete(id);
        byTask.set(id, {
            change,
            first: before?.first ?? change,
            inserted: change.event === "INSERT" || (before?.inserted ?? false),
            silentRepeat:
                (before?.silentRepeat ?? false) ||
                (before !== undefined && repeatsRow(before.change, change)),
        });
    }
    return byTask;
}

/**
 * `next` written over `current`, keeping `current`'s value (the same object)
 * for every field that did not change, and `current` itself when nothing
 * did: an optimistic edit's rollback (#506) compares by identity.
 */
function mergeTask(current: Task, next: Task): Task {
    let merged: Record<string, unknown> | undefined;
    const keys = new Set([...Object.keys(current), ...Object.keys(next)]);
    for (const key of keys) {
        const value = next[key as keyof Task];
        if (sameValue(current[key as keyof Task], value)) continue;
        merged ??= { ...current };
        if (value === undefined) {
            delete merged[key];
        } else {
            merged[key] = value;
        }
    }
    return (merged as Task | undefined) ?? current;
}

/**
 * Open blockers of `task` after the run, or `undefined` when they stay as
 * they are. A blocker goes when it was archived or deleted, or when it was
 * read again and no longer blocks `task` (its Task Link was removed).
 */
function nextBlockerIds(
    task: Task,
    edit: CacheEdit,
    blockersOf: ReadonlyMap<string, readonly string[]>
): string[] | undefined {
    const current = task.blockerIds ?? [];
    const kept = current.filter(
        (id) =>
            !edit.goneBlockers.has(id) &&
            (edit.blocks?.get(id)?.includes(task.id) ?? true)
    );
    const fresh = (blockersOf.get(task.id) ?? []).filter(
        (id) => !kept.includes(id)
    );
    if (kept.length === current.length && fresh.length === 0) return undefined;
    return [...kept, ...fresh];
}

/**
 * The Project's Tasks caches as they are now: every loaded Board and the
 * two Project lists (palette, pickers).
 */
function readCaches(queryClient: QueryClient, projectId: string) {
    const boards = queryClient
        .getQueriesData<BoardTasksCache>({
            queryKey: taskKeys.boardAll(projectId),
        })
        .flatMap(([queryKey, data]) =>
            data ? [{ boardId: String(queryKey[3]), data, queryKey }] : []
        );
    const lists = [false, true].flatMap((includeArchived) => {
        const queryKey = taskKeys.project(projectId, includeArchived);
        const data = queryClient.getQueryData<Task[]>(queryKey);
        return data ? [{ data, includeArchived, queryKey }] : [];
    });

    const lookup = (id: string): CachedTask | undefined => {
        for (const { boardId, data } of boards) {
            const task = data.tasks.find((item) => item.id === id);
            if (task) {
                return {
                    boardId,
                    position: data.taskPositions.get(id),
                    task,
                };
            }
        }
        for (const { data } of lists) {
            const task = data.find((item) => item.id === id);
            if (task) return { task };
        }
        return undefined;
    };

    /** Write `next` unless the query is mid-fetch: then read it again. */
    const put = <T>(queryKey: QueryKey, current: T, next: T) => {
        if (next === current) return;
        if (queryClient.getQueryState(queryKey)?.fetchStatus === "fetching") {
            // Its answer may predate the event.
            refetchWithoutCancel(queryClient, queryKey);
            return;
        }
        queryClient.setQueryData(queryKey, next);
    };

    return {
        /**
         * Whether the column is a Done column, from that Board's cached
         * columns; undefined when they are not loaded.
         */
        columnDone: (boardId: string, status: string) =>
            queryClient
                .getQueryData<BoardColumn[]>(
                    boardKeys.columns(projectId, boardId)
                )
                ?.find((item) => item.id === status)?.isDone,
        hasBoard: (boardId: string) =>
            boards.some((entry) => entry.boardId === boardId),
        /** A Project list that holds Tasks with this archive state. */
        hasList: (active: boolean) =>
            lists.some((entry) => active || entry.includeArchived),
        lookup,
        /** A cached Task shows this one as an open blocker. */
        namedAsBlocker: (id: string) =>
            boards.some(({ data }) =>
                data.tasks.some((item) => item.blockerIds?.includes(id))
            ) ||
            lists.some(({ data }) =>
                data.some((item) => item.blockerIds?.includes(id))
            ),
        /** A cached Task names this one as its Parent. */
        namedAsParent: (id: string) =>
            boards.some(({ data }) =>
                data.tasks.some((item) => item.parentId === id)
            ) ||
            lists.some(({ data }) => data.some((item) => item.parentId === id)),
        write: (edit: CacheEdit) => {
            for (const { boardId, data, queryKey } of boards) {
                put(queryKey, data, editBoard(data, boardId, edit));
            }
            for (const { data, includeArchived, queryKey } of lists) {
                put(queryKey, data, editList(data, includeArchived, edit));
            }
        },
    };
}

/** The Project's Epics, read again (their rollups moved). */
function refetchEpics(queryClient: QueryClient, projectId: string) {
    refetchWithoutCancel(queryClient, taskKeys.epics(projectId));
}

/** `next` is an UPDATE whose `tasks` columns equal those of `previous`. */
function repeatsRow(
    previous: TaskRealtimeChange,
    next: TaskRealtimeChange
): boolean {
    if (previous.event === "DELETE" || next.event !== "UPDATE") return false;
    const previousRow = parseTaskColumns(previous.record);
    const nextRow = parseTaskColumns(next.record);
    return (
        previousRow !== undefined &&
        nextRow !== undefined &&
        sameValue(previousRow, nextRow)
    );
}

/** Queries waiting for their fetch under way to settle, per client. */
const refetchesAfterFetch = new WeakMap<QueryClient, Set<string>>();

/** The columns a Task list sorts by, its position read from `positions`. */
function orderColumns(
    task: Task,
    positions?: ReadonlyMap<string, number>
): TaskOrderColumns {
    return {
        created_at: task.createdAt,
        id: task.id,
        position: positions?.get(task.id) ?? 0,
    };
}

/**
 * Read a query again without cancelling a fetch under way: TanStack's
 * `invalidateQueries` cancels it and starts over, so a steady stream of
 * events never lets a big Board finish. That fetch's answer may predate the
 * event, so the query is read again once it settles (once, however many
 * runs ask meanwhile).
 */
function refetchWithoutCancel(queryClient: QueryClient, queryKey: QueryKey) {
    const queryCache = queryClient.getQueryCache();
    const query = queryCache.find({ exact: true, queryKey });
    if (query?.state.fetchStatus !== "fetching") {
        void queryClient.invalidateQueries(
            { exact: true, queryKey },
            { cancelRefetch: false }
        );
        return;
    }
    const waiting = refetchesAfterFetch.get(queryClient) ?? new Set<string>();
    refetchesAfterFetch.set(queryClient, waiting);
    if (waiting.has(query.queryHash)) return;
    waiting.add(query.queryHash);
    const unsubscribe = queryCache.subscribe((event) => {
        if (event.query !== query) return;
        const removed = event.type === "removed";
        if (!removed && query.state.fetchStatus === "fetching") return;
        unsubscribe();
        waiting.delete(query.queryHash);
        if (removed) return;
        void queryClient.invalidateQueries(
            { exact: true, queryKey },
            { cancelRefetch: false }
        );
    });
}

/** A new Task's row puts it in an Epic's rollup (or is an Epic). */
function rowInEpics(row: DatabaseBoardTaskColumns): boolean {
    return (
        row.task_type === "epic" ||
        (row.epic_id ?? null) !== null ||
        (row.parent_id ?? null) !== null
    );
}

/** Deep equality of Task field values (plain data); `undefined` = absent. */
function sameValue(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true;
    if (
        typeof left !== "object" ||
        typeof right !== "object" ||
        left === null ||
        right === null
    ) {
        return false;
    }
    if (Array.isArray(left) !== Array.isArray(right)) return false;
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = new Set([
        ...Object.keys(leftRecord),
        ...Object.keys(rightRecord),
    ]);
    for (const key of keys) {
        if (!sameValue(leftRecord[key], rightRecord[key])) return false;
    }
    return true;
}

/**
 * Whether a change can move an Epic's rollup (`project_epics`): count, Done,
 * points; or an Epic's own row (title, colour, column, Board, archive).
 */
function touchesEpics(before: Task, after: Task): boolean {
    if (
        before.epicId !== after.epicId ||
        before.parentId !== after.parentId ||
        before.parentEpicId !== after.parentEpicId ||
        before.type !== after.type
    ) {
        return true;
    }
    if (!inEpics(before) && !inEpics(after)) return false;
    if (
        before.status !== after.status ||
        before.estimate !== after.estimate ||
        before.archivedAt !== after.archivedAt ||
        before.boardId !== after.boardId
    ) {
        return true;
    }
    return (
        after.type === "epic" &&
        (before.title !== after.title || before.epicColor !== after.epicColor)
    );
}

function withGitLinkChange(task: Task, change: TaskRealtimeChange): Task {
    if (change.kind !== "git-link") return task;
    if (change.event === "DELETE")
        return withoutTaskGitLink(task, change.linkId);
    const link = parseTaskGitLinkRow(change.record);
    if (!link || link.task_id !== task.id) return task;
    const next = withTaskGitLink(task, link);
    return sameValue(next, task) ? task : next;
}
