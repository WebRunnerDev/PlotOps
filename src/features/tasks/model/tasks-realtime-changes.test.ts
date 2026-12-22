import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
    BoardTasksCache,
    ProjectEpic,
    Task,
    TaskDetails,
} from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { DatabaseBoardTaskColumns } from "@/features/tasks/api/board-mappers";
import type { ChangedTask } from "@/features/tasks/api/tasks-api";

import { taskKeys } from "@/entities/task";
import { boardKeys } from "@/features/boards";

import { editTasksOptimistically } from "./optimistic-tasks-edit";
import {
    applyTaskRealtimeChanges,
    showCreatedTask,
    type TaskRealtimeChange,
    taskRealtimeChange,
} from "./tasks-realtime-changes";

const projectId = "project-1";
const boardA = "board-a";
const boardB = "board-b";

let queryClient: QueryClient;
/** Tasks the fake server answers a by-id read with. */
let server: Map<string, ChangedTask>;
const fetchChangedTasks = vi.fn(async (ids: readonly string[]) =>
    ids.flatMap((id) => {
        const found = server.get(id);
        return found ? [found] : [];
    })
);

beforeEach(() => {
    queryClient = new QueryClient({
        defaultOptions: { queries: { gcTime: Infinity, retry: false } },
    });
    server = new Map();
    fetchChangedTasks.mockClear();
});

function apply(
    changes: TaskRealtimeChange[],
    signal = new AbortController().signal
) {
    return applyTaskRealtimeChanges(queryClient, projectId, changes, {
        fetchChangedTasks,
        signal,
    });
}

function board(boardId: string): BoardTasksCache | undefined {
    return queryClient.getQueryData<BoardTasksCache>(
        taskKeys.board(projectId, boardId)
    );
}

/** Ids of one column of a Board, top to bottom. */
function column(boardId: string, status: string): string[] {
    return (board(boardId)?.tasks ?? [])
        .filter((item) => item.status === status)
        .map((item) => item.id);
}

function detailsInvalidated(taskId: string): boolean {
    return (
        queryClient.getQueryState(taskKeys.details(projectId, taskId))
            ?.isInvalidated ?? false
    );
}

function epicsInvalidated(): boolean {
    return (
        queryClient.getQueryState(taskKeys.epics(projectId))?.isInvalidated ??
        false
    );
}

/** A `tasks` row as a Realtime payload carries it. */
function row(
    item: Task,
    position: number,
    patch: Partial<DatabaseBoardTaskColumns> = {}
): DatabaseBoardTaskColumns {
    return {
        archived_at: item.archivedAt ?? null,
        archived_by: item.archivedBy?.id ?? null,
        assignee_id: item.assignee?.id ?? null,
        author_id: item.author?.id ?? null,
        board_id: item.boardId,
        // Realtime writes the instant with microseconds and an offset.
        created_at: item.createdAt.replace(".000Z", ".000000+00:00"),
        deadline: item.deadline ?? null,
        epic_color: item.epicColor ?? null,
        epic_id: item.epicId ?? null,
        estimate: item.estimate ?? null,
        id: item.id,
        linked_commit_sha: item.linkedCommitSha ?? null,
        parent_id: item.parentId ?? null,
        position,
        priority: item.priority ?? null,
        project_id: projectId,
        sprint_id: item.sprintId ?? null,
        sprint_position: item.sprintPosition ?? null,
        status: item.status,
        task_key: item.key,
        task_type: item.type,
        title: item.title,
        ...patch,
    };
}

function seedBoard(boardId: string, tasks: Task[]) {
    seedColumns(boardId);
    queryClient.setQueryData<BoardTasksCache>(
        taskKeys.board(projectId, boardId),
        {
            taskPositions: new Map(
                tasks.map((item) => [
                    item.id,
                    tasks
                        .filter((other) => other.status === item.status)
                        .indexOf(item),
                ])
            ),
            tasks,
        }
    );
}

/** A Board's columns as the open Board has them: only `done` is Done. */
function seedColumns(boardId: string) {
    queryClient.setQueryData<BoardColumn[]>(
        boardKeys.columns(projectId, boardId),
        [
            { id: "todo", isDone: false, name: "To Do" },
            { id: "in_progress", isDone: false, name: "In Progress" },
            { id: "done", isDone: true, name: "Done" },
        ]
    );
}

function seedEpics() {
    queryClient.setQueryData<ProjectEpic[]>(taskKeys.epics(projectId), []);
}

function task(id: string, patch: Partial<Task> = {}): Task {
    return {
        assignee: { id: "user-1", name: "Ada" },
        author: { id: "user-1", name: "Ada" },
        boardId: boardA,
        createdAt: "2026-11-01T00:00:00.000Z",
        id,
        key: id.toUpperCase(),
        labelIds: ["label-1"],
        status: "todo",
        title: `Title ${id}`,
        type: "task",
        ...patch,
    };
}

function update(
    item: Task,
    position: number,
    patch: Partial<DatabaseBoardTaskColumns> = {}
): TaskRealtimeChange {
    return {
        event: "UPDATE",
        kind: "task",
        record: row(item, position, patch),
    };
}

describe("applyTaskRealtimeChanges", () => {
    it("moves a Task to another column from the event alone, with no request", async () => {
        const a = task("a");
        seedBoard(boardA, [a, task("b"), task("c", { status: "done" })]);

        await apply([update(a, 0, { status: "done" })]);

        expect(fetchChangedTasks).not.toHaveBeenCalled();
        expect(column(boardA, "todo")).toEqual(["b"]);
        expect(column(boardA, "done")).toEqual(["a", "c"]);
        // Labels and people the event does not carry stay on the Task.
        expect(board(boardA)?.tasks[0]?.labelIds).toEqual(["label-1"]);
    });

    it("reorders a column as a colleague's drag renumbers it", async () => {
        const [a, b, c] = [task("a"), task("b"), task("c")];
        seedBoard(boardA, [a, b, c]);

        await apply([update(c, 0), update(a, 1), update(b, 2)]);

        expect(fetchChangedTasks).not.toHaveBeenCalled();
        expect(column(boardA, "todo")).toEqual(["c", "a", "b"]);
    });

    it("reads the one Task again when the event may hide a Labels change, leaving other Boards alone", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        seedBoard(boardB, [task("x", { boardId: boardB })]);
        const boardBefore = board(boardB);
        server.set("a", {
            blocksTaskIds: [],
            position: 0,
            task: { ...a, labelIds: ["label-2"], title: "Renamed" },
        });

        await apply([update(a, 0, { title: "Renamed" })]);

        expect(fetchChangedTasks).toHaveBeenCalledOnce();
        expect(fetchChangedTasks.mock.calls[0]?.[0]).toEqual(["a"]);
        expect(board(boardA)?.tasks[0]).toMatchObject({
            labelIds: ["label-2"],
            title: "Renamed",
        });
        expect(board(boardB)).toBe(boardBefore);
        expect(
            queryClient.getQueryState(taskKeys.board(projectId, boardB))
                ?.isInvalidated
        ).toBe(false);
    });

    it("reads the Task again when a Labels change is followed by a move in the same burst", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        server.set("a", {
            blocksTaskIds: [],
            position: 0,
            task: { ...a, labelIds: ["label-2"], status: "done" },
        });

        // `update_task_details` writes the unchanged row, then the Labels;
        // a status change comes right after it.
        await apply([update(a, 0), update(a, 0, { status: "done" })]);

        expect(fetchChangedTasks).toHaveBeenCalledOnce();
        expect(fetchChangedTasks.mock.calls[0]?.[0]).toEqual(["a"]);
        expect(board(boardA)?.tasks[0]?.labelIds).toEqual(["label-2"]);
    });

    it("reads the Task again when a Labels change sits between two moves", async () => {
        const a = task("a");
        seedBoard(boardA, [a, task("b", { status: "done" })]);
        server.set("a", {
            blocksTaskIds: [],
            position: 1,
            task: { ...a, labelIds: ["label-2"], status: "done" },
        });

        await apply([
            update(a, 0, { status: "done" }),
            update(a, 0, { status: "done" }),
            update(a, 1, { status: "done" }),
        ]);

        expect(fetchChangedTasks).toHaveBeenCalledOnce();
        expect(column(boardA, "done")).toEqual(["b", "a"]);
        expect(
            board(boardA)?.tasks.find((item) => item.id === "a")?.labelIds
        ).toEqual(["label-2"]);
    });

    it("reads every Task of a burst of events in one request", async () => {
        const tasks = ["a", "b", "c"].map((id) => task(id));
        seedBoard(boardA, tasks);
        for (const [index, item] of tasks.entries()) {
            server.set(item.id, {
                blocksTaskIds: [],
                position: index,
                task: { ...item, priority: "high" },
            });
        }

        await apply(
            tasks.map((item, index) =>
                update(item, index, { priority: "high" })
            )
        );

        expect(fetchChangedTasks).toHaveBeenCalledOnce();
        expect(fetchChangedTasks.mock.calls[0]?.[0]).toEqual(["a", "b", "c"]);
        expect(board(boardA)?.tasks.map((item) => item.priority)).toEqual([
            "high",
            "high",
            "high",
        ]);
    });

    it("moves a Task between Boards: it leaves one and joins the other, Labels kept", async () => {
        const a = task("a");
        seedBoard(boardA, [a, task("b")]);
        seedBoard(boardB, [task("x", { boardId: boardB })]);

        await apply([update(a, 1, { board_id: boardB })]);

        expect(fetchChangedTasks).not.toHaveBeenCalled();
        expect(column(boardA, "todo")).toEqual(["b"]);
        expect(column(boardB, "todo")).toEqual(["x", "a"]);
        expect(board(boardB)?.tasks[1]?.labelIds).toEqual(["label-1"]);
    });

    it("reads a Task new to this client once and puts it in its place", async () => {
        const b = task("b");
        seedBoard(boardA, [task("a"), b]);
        const created = task("n", { createdAt: "2026-11-02T00:00:00.000Z" });
        server.set("n", { blocksTaskIds: [], position: 1, task: created });

        // Inserted between a and b: b is renumbered in the same burst.
        await apply([
            { event: "INSERT", kind: "task", record: row(created, 1) },
            update(b, 2),
        ]);

        expect(fetchChangedTasks).toHaveBeenCalledOnce();
        expect(column(boardA, "todo")).toEqual(["a", "n", "b"]);
    });

    it("costs nothing for the echo of a Task this client created", async () => {
        const created = task("n");
        seedBoard(boardA, [task("a"), created]);

        await apply([
            { event: "INSERT", kind: "task", record: row(created, 1) },
        ]);

        expect(fetchChangedTasks).not.toHaveBeenCalled();
        expect(column(boardA, "todo")).toEqual(["a", "n"]);
    });

    it("reads nothing for a Task no open view shows", async () => {
        seedBoard(boardA, [task("a")]);
        const elsewhere = task("z", { boardId: boardB });

        await apply([update(elsewhere, 0, { title: "Renamed" })]);

        expect(fetchChangedTasks).not.toHaveBeenCalled();
    });

    it("reads the Task again when the payload lost its long title (Realtime's size limit)", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        server.set("a", { blocksTaskIds: [], position: 0, task: a });
        const record: Partial<DatabaseBoardTaskColumns> = row(a, 0);
        delete record.title;

        await apply([{ event: "UPDATE", kind: "task", record }]);

        expect(fetchChangedTasks).toHaveBeenCalledOnce();
    });

    it("drops a Task the by-id read no longer returns", async () => {
        const a = task("a");
        seedBoard(boardA, [a, task("b")]);

        await apply([update(a, 0, { title: "Gone meanwhile" })]);

        expect(column(boardA, "todo")).toEqual(["b"]);
    });

    it("writes nothing when a drag cut the run short", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        const before = board(boardA);
        const abort = new AbortController();
        fetchChangedTasks.mockImplementationOnce(async () => {
            abort.abort();
            return [
                {
                    blocksTaskIds: [],
                    position: 0,
                    task: { ...a, title: "Late" },
                },
            ];
        });

        await apply([update(a, 0, { title: "Late" })], abort.signal);

        expect(board(boardA)).toBe(before);
    });

    describe("Epics", () => {
        it("refetch when a Task in an Epic changes status", async () => {
            const a = task("a", { epicId: "epic-1" });
            seedBoard(boardA, [a]);
            seedEpics();

            await apply([update(a, 0, { status: "done" })]);

            expect(epicsInvalidated()).toBe(true);
        });

        it("refetch when a Task joins an Epic", async () => {
            const a = task("a");
            seedBoard(boardA, [a]);
            seedEpics();
            server.set("a", {
                blocksTaskIds: [],
                position: 0,
                task: { ...a, epicId: "epic-1" },
            });

            await apply([update(a, 0, { epic_id: "epic-1" })]);

            expect(epicsInvalidated()).toBe(true);
        });

        it("refetch when a Subtask of a Parent in an Epic changes its Estimate", async () => {
            const sub = task("s", { parentEpicId: "epic-1", parentId: "p" });
            seedBoard(boardA, [sub]);
            seedEpics();
            server.set("s", {
                blocksTaskIds: [],
                position: 0,
                task: { ...sub, estimate: 3 },
            });

            await apply([update(sub, 0, { estimate: 3 })]);

            expect(epicsInvalidated()).toBe(true);
        });

        it("stay when a Task in an Epic is only renamed", async () => {
            const a = task("a", { epicId: "epic-1" });
            seedBoard(boardA, [a]);
            seedEpics();
            server.set("a", {
                blocksTaskIds: [],
                position: 0,
                task: { ...a, title: "Renamed" },
            });

            await apply([update(a, 0, { title: "Renamed" })]);

            expect(epicsInvalidated()).toBe(false);
        });

        it("refetch once for a Task this client creates in an Epic, not again for its echo", async () => {
            const created = task("n", { epicId: "epic-1" });
            seedBoard(boardA, [created]);
            seedEpics();

            showCreatedTask(queryClient, projectId, created);
            expect(epicsInvalidated()).toBe(true);

            seedEpics();
            await apply([
                { event: "INSERT", kind: "task", record: row(created, 0) },
            ]);

            expect(fetchChangedTasks).not.toHaveBeenCalled();
            expect(epicsInvalidated()).toBe(false);
        });

        it("stay when this client creates a Task outside any Epic", () => {
            seedEpics();

            showCreatedTask(queryClient, projectId, task("n"));

            expect(epicsInvalidated()).toBe(false);
        });

        it("reach Subtasks when their Parent on a Board not loaded changes Epic", async () => {
            seedBoard(boardA, [
                task("s", {
                    parentEpicId: "e1",
                    parentId: "p",
                    parentKey: "P",
                }),
            ]);
            const parent = task("p", { boardId: boardB, epicId: "e1" });
            server.set("p", {
                blocksTaskIds: [],
                position: 0,
                task: { ...parent, epicId: "e2" },
            });

            await apply([update(parent, 0, { epic_id: "e2" })]);

            expect(fetchChangedTasks).toHaveBeenCalledOnce();
            expect(fetchChangedTasks.mock.calls[0]?.[0]).toEqual(["p"]);
            expect(board(boardA)?.tasks).toMatchObject([
                { id: "s", parentEpicId: "e2" },
            ]);
            expect(board(boardB)).toBeUndefined();
        });

        it("stay when a Task outside any Epic changes status", async () => {
            const a = task("a");
            seedBoard(boardA, [a]);
            seedEpics();

            await apply([update(a, 0, { status: "done" })]);

            expect(epicsInvalidated()).toBe(false);
        });
    });

    describe("blockers", () => {
        it("clears the blocker badge when the blocker is archived", async () => {
            const blocker = task("a");
            const blocked = task("b", {
                blockerIds: ["a"],
                hasOpenBlocker: true,
            });
            seedBoard(boardA, [blocker, blocked]);

            await apply([
                update(blocker, 0, {
                    archived_at: "2026-11-03T00:00:00+00:00",
                    archived_by: "user-1",
                }),
            ]);

            expect(column(boardA, "todo")).toEqual(["b"]);
            expect(board(boardA)?.tasks[0]?.hasOpenBlocker).toBe(false);
            expect(board(boardA)?.tasks[0]?.blockerIds).toBeUndefined();
        });

        it("clears the blocker badge when a blocker on a Board not loaded is archived", async () => {
            seedBoard(boardA, [
                task("y", { blockerIds: ["x"], hasOpenBlocker: true }),
            ]);
            const blocker = task("x", { boardId: boardB });

            await apply([
                update(blocker, 0, {
                    archived_at: "2026-11-03T00:00:00+00:00",
                    archived_by: "user-1",
                }),
            ]);

            expect(board(boardA)?.tasks[0]).toMatchObject({
                blockerIds: undefined,
                hasOpenBlocker: false,
            });
            expect(fetchChangedTasks).not.toHaveBeenCalled();
        });

        it("drops the badge when the blocker, read again, no longer blocks the Task", async () => {
            const blocker = task("a");
            const blocked = task("b", {
                blockerIds: ["a"],
                hasOpenBlocker: true,
            });
            seedBoard(boardA, [blocker, blocked]);
            server.set("a", {
                blocksTaskIds: [],
                position: 0,
                task: { ...blocker, title: "Renamed" },
            });

            await apply([update(blocker, 0, { title: "Renamed" })]);

            const blockedTask = board(boardA)?.tasks.find(
                (item) => item.id === "b"
            );
            expect(blockedTask?.blockerIds).toBeUndefined();
            expect(blockedTask?.hasOpenBlocker).toBe(false);
        });

        it("clears the badge when the blocker moves to a Done column (BUG-299)", async () => {
            const blocker = task("a");
            const blocked = task("b", {
                blockerIds: ["a"],
                hasOpenBlocker: true,
            });
            seedBoard(boardA, [blocker, blocked]);
            server.set("a", {
                blocksTaskIds: [],
                position: 0,
                task: { ...blocker, status: "done" },
            });

            await apply([update(blocker, 0, { status: "done" })]);

            expect(fetchChangedTasks).toHaveBeenCalledWith(["a"]);
            expect(
                board(boardA)?.tasks.find((item) => item.id === "b")
            ).toMatchObject({ blockerIds: undefined, hasOpenBlocker: false });
        });

        it("clears the badge when a blocker on a Board not loaded moves to Done (BUG-299)", async () => {
            seedBoard(boardA, [
                task("y", { blockerIds: ["x"], hasOpenBlocker: true }),
            ]);
            const blocker = task("x", { boardId: boardB });
            server.set("x", {
                blocksTaskIds: [],
                position: 0,
                task: { ...blocker, status: "done" },
            });

            await apply([update(blocker, 0, { status: "done" })]);

            expect(fetchChangedTasks).toHaveBeenCalledWith(["x"]);
            expect(board(boardA)?.tasks[0]).toMatchObject({
                blockerIds: undefined,
                hasOpenBlocker: false,
            });
        });

        it("brings the badge back when the blocker leaves the Done column (BUG-299)", async () => {
            const blocker = task("a", { status: "done" });
            const blocked = task("b");
            seedBoard(boardA, [blocker, blocked]);
            server.set("a", {
                blocksTaskIds: ["b"],
                position: 0,
                task: { ...blocker, status: "todo" },
            });

            await apply([update(blocker, 0, { status: "todo" })]);

            expect(fetchChangedTasks).toHaveBeenCalledWith(["a"]);
            expect(
                board(boardA)?.tasks.find((item) => item.id === "b")
            ).toMatchObject({ blockerIds: ["a"], hasOpenBlocker: true });
        });

        it("reads nothing when a Task that blocks no one moves to Done", async () => {
            const a = task("a");
            seedBoard(boardA, [a, task("b")]);

            await apply([update(a, 0, { status: "done" })]);

            expect(fetchChangedTasks).not.toHaveBeenCalled();
        });

        it("brings the badge back when the blocker is restored", async () => {
            const blocked = task("b");
            seedBoard(boardA, [blocked]);
            const restored = task("a");
            server.set("a", {
                blocksTaskIds: ["b"],
                position: 1,
                task: restored,
            });

            await apply([update(restored, 1)]);

            const blockedTask = board(boardA)?.tasks.find(
                (item) => item.id === "b"
            );
            expect(blockedTask?.blockerIds).toEqual(["a"]);
            expect(blockedTask?.hasOpenBlocker).toBe(true);
        });
    });

    it("shows a colleague's new branch on the Task from the event alone", async () => {
        seedBoard(boardA, [task("a")]);

        await apply([
            {
                event: "INSERT",
                kind: "git-link",
                record: {
                    branch_name: "feat/A-1",
                    created_at: "2026-11-03T00:00:00+00:00",
                    id: "link-1",
                    pr_number: 7,
                    pr_state: "open",
                    pr_url: "https://github.com/o/r/pull/7",
                    project_id: projectId,
                    repository_id: "repo-1",
                    task_id: "a",
                },
            },
        ]);

        expect(fetchChangedTasks).not.toHaveBeenCalled();
        expect(board(boardA)?.tasks[0]).toMatchObject({
            branchName: "feat/A-1",
            pr: { number: 7, state: "open" },
        });
    });

    it("marks whether each Board holds Tasks stale on a Task event, not on a Git link event", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        const hasTasksKey = taskKeys.boardHasTasks(projectId, boardB);
        queryClient.setQueryData(hasTasksKey, false);
        const hasTasksInvalidated = () =>
            queryClient.getQueryState(hasTasksKey)?.isInvalidated ?? false;

        await apply([
            {
                event: "DELETE",
                kind: "git-link",
                linkId: "link-1",
            },
        ]);
        expect(hasTasksInvalidated()).toBe(false);

        await apply([update(a, 0, { board_id: boardB })]);
        expect(hasTasksInvalidated()).toBe(true);
    });

    it("marks every Team Tasks list stale on a Task event, not on a Git link event", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        const teamKey = taskKeys.team("team-1");
        queryClient.setQueryData(teamKey, []);
        const teamInvalidated = () =>
            queryClient.getQueryState(teamKey)?.isInvalidated ?? false;

        await apply([
            {
                event: "DELETE",
                kind: "git-link",
                linkId: "link-1",
            },
        ]);
        expect(teamInvalidated()).toBe(false);

        await apply([update(a, 0, { title: "Renamed" })]);
        expect(teamInvalidated()).toBe(true);
    });

    it("refreshes the drawer of the changed Task and of Tasks linked to it, no other", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        const details = (id: string, otherId?: string): TaskDetails => ({
            id,
            relatedTasks: otherId
                ? [
                      {
                          direction: "outgoing",
                          id: `link-${id}`,
                          kind: "relates_to",
                          otherBoardId: boardA,
                          otherId,
                          otherKey: otherId.toUpperCase(),
                          otherStatus: "todo",
                          otherTitle: "",
                      },
                  ]
                : undefined,
        });
        for (const [id, other] of [
            ["a", undefined],
            ["peer", "a"],
            ["unrelated", "z"],
        ] as const) {
            queryClient.setQueryData(
                taskKeys.details(projectId, id),
                details(id, other)
            );
        }

        await apply([update(a, 0, { status: "done" })]);

        expect(detailsInvalidated("a")).toBe(true);
        expect(detailsInvalidated("peer")).toBe(true);
        expect(detailsInvalidated("unrelated")).toBe(false);
    });

    it("puts a Task this client created in the Project lists, newest first, with no request", () => {
        const older = task("a");
        queryClient.setQueryData(taskKeys.project(projectId, false), [older]);
        const created = task("n", { createdAt: "2026-11-05T00:00:00.000Z" });

        showCreatedTask(queryClient, projectId, created);

        expect(
            queryClient
                .getQueryData<Task[]>(taskKeys.project(projectId, false))
                ?.map((item) => item.id)
        ).toEqual(["n", "a"]);
        expect(fetchChangedTasks).not.toHaveBeenCalled();
    });

    it("keeps the Project lists (palette) in step, archived ones in the archive list only", async () => {
        const a = task("a");
        const b = task("b", { createdAt: "2026-11-02T00:00:00.000Z" });
        seedBoard(boardA, [a, b]);
        queryClient.setQueryData(taskKeys.project(projectId, false), [b, a]);
        queryClient.setQueryData(taskKeys.project(projectId, true), [b, a]);
        server.set("a", {
            blocksTaskIds: [],
            position: 0,
            task: {
                ...a,
                archivedAt: "2026-11-03T00:00:00.000Z",
                archivedBy: { id: "user-1", name: "Ada" },
            },
        });

        await apply([
            update(a, 0, {
                archived_at: "2026-11-03T00:00:00+00:00",
                archived_by: "user-1",
            }),
        ]);

        const ids = (includeArchived: boolean) =>
            queryClient
                .getQueryData<Task[]>(
                    taskKeys.project(projectId, includeArchived)
                )
                ?.map((item) => item.id);
        expect(ids(false)).toEqual(["b"]);
        expect(ids(true)).toEqual(["b", "a"]);
        expect(fetchChangedTasks).toHaveBeenCalledOnce();
    });

    it("lets a Board's fetch under way finish, then reads the Board again for the events", async () => {
        const a = task("a");
        seedBoard(boardA, [a]);
        const fetches: Array<{
            resolve: (data: BoardTasksCache) => void;
            signal: AbortSignal;
        }> = [];
        const observer = new QueryObserver<BoardTasksCache>(queryClient, {
            queryFn: ({ signal }) =>
                new Promise<BoardTasksCache>((resolve) => {
                    fetches.push({ resolve, signal });
                }),
            queryKey: taskKeys.board(projectId, boardA),
            staleTime: Infinity,
        });
        const unsubscribe = observer.subscribe(() => {});
        void observer.refetch();
        expect(fetches).toHaveLength(1);

        await apply([update(a, 0, { status: "done" })]);
        await apply([update(a, 0, { status: "done" })]);

        // The answer under way predates the events: kept, then read again.
        expect(fetches[0]?.signal.aborted).toBe(false);
        expect(fetches).toHaveLength(1);
        fetches[0]?.resolve({
            taskPositions: new Map([["a", 0]]),
            tasks: [a],
        });
        await vi.waitFor(() => expect(fetches).toHaveLength(2));
        fetches[1]?.resolve({
            taskPositions: new Map([["a", 0]]),
            tasks: [{ ...a, status: "done" }],
        });
        await vi.waitFor(() => expect(column(boardA, "done")).toEqual(["a"]));
        expect(fetches).toHaveLength(2);
        unsubscribe();
    });

    it("leaves a pending optimistic edit's rollback working (#506)", async () => {
        const a = task("a", { priority: "low" });
        seedBoard(boardA, [a]);
        const rollback = editTasksOptimistically(
            queryClient,
            projectId,
            boardA,
            (current) => ({
                ...current,
                tasks: current.tasks.map((item) => ({
                    ...item,
                    priority: "urgent" as const,
                })),
            })
        );

        // The write landed; its echo comes with a colleague's move, while
        // this client still waits for the write's answer.
        await apply([update(a, 0, { priority: "urgent", status: "done" })]);
        rollback();

        expect(board(boardA)?.tasks[0]).toMatchObject({
            priority: "low",
            status: "done",
        });
    });
});

describe("taskRealtimeChange", () => {
    it("names the deleted row by its primary key, all a DELETE carries", () => {
        expect(
            taskRealtimeChange("tasks", {
                eventType: "DELETE",
                new: {},
                old: { id: "a" },
            })
        ).toEqual({ event: "DELETE", kind: "task", taskId: "a" });
    });

    it("passes an UPDATE's new row on", () => {
        expect(
            taskRealtimeChange("task_git_links", {
                eventType: "UPDATE",
                new: { id: "link-1" },
                old: { id: "link-1" },
            })
        ).toEqual({
            event: "UPDATE",
            kind: "git-link",
            record: { id: "link-1" },
        });
    });
});
