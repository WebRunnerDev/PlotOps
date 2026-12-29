import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TaskLinkPeer } from "@/entities/task";

import { guestTasksProvider } from "@/features/tasks/api/guest-tasks";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";

/** Whether a Task Link peer the drawer loads for a Task matches (#426). */
async function hasRelatedTask(
    taskId: string,
    matches: (peer: TaskLinkPeer) => boolean
): Promise<boolean> {
    const details = await guestTasksProvider.fetchTaskDetails(taskId);
    return (details?.relatedTasks ?? []).some((peer) => matches(peer));
}

function stubSessionStorage() {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    });
    return store;
}

beforeEach(() => {
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("guest tasks provider happy path", () => {
    it("create / edit / column move / status persist across refresh", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const projectId = board.projectId;
        const boardId = board.id;
        const columnIds = board.columns.map((column) => column.id);
        expect(columnIds.length).toBeGreaterThan(1);

        const provider = resolveTasksProvider(true);
        expect(provider).toBe(guestTasksProvider);

        const created = await provider.createTaskRecord(
            projectId,
            boardId,
            columnIds[0]!,
            "Guest happy-path task"
        );
        expect(created.title).toBe("Guest happy-path task");
        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === created.id)
        ).toBe(true);

        await provider.updateTaskDetails(created.id, {
            description: "Edited in sandbox",
            estimate: 5,
            priority: "high",
            title: "Guest happy-path task (edited)",
        });

        await provider.persistTaskMoves(boardId, [
            {
                id: created.id,
                position: 0,
                status: columnIds[1]!,
            },
        ]);

        await provider.updateTaskRecord(created.id, {
            status: columnIds[1]!,
        });

        // Simulate in-session refresh: re-import guest-mode against same storage.
        vi.resetModules();
        const refreshed = await import("@/features/guest-mode");
        const { resolveTasksProvider: resolveAgain } =
            await import("@/features/tasks/api/resolve-tasks-provider");
        const after = refreshed.getGuestSandbox()!;
        const task = after.tasks.find((item) => item.id === created.id);
        expect(task).toBeDefined();
        expect(task!.title).toBe("Guest happy-path task (edited)");
        expect(task!.description).toBe("Edited in sandbox");
        expect(task!.priority).toBe("high");
        expect(task!.estimate).toBe(5);
        expect(task!.status).toBe(columnIds[1]);

        const boardCache = await resolveAgain(true).fetchBoardTasks(boardId);
        expect(
            boardCache.tasks.some(
                (item) => item.id === created.id && item.status === columnIds[1]
            )
        ).toBe(true);
    });

    it("bulk archiveTaskRecords archives multiple guest tasks", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const boardId = board.id;
        const columnIds = board.columns.map((column) => column.id);
        const provider = resolveTasksProvider(true);

        const a = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Bulk A"
        );
        const b = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Bulk B"
        );

        const { archivedCount } = await provider.archiveTaskRecords([
            a.id,
            b.id,
        ]);
        expect(archivedCount).toBe(2);

        const boardAfter = await provider.fetchBoardTasks(boardId);
        expect(boardAfter.tasks.some((task) => task.id === a.id)).toBe(false);
        expect(boardAfter.tasks.some((task) => task.id === b.id)).toBe(false);

        const archived = await provider.fetchArchivedTasks(boardId);
        expect(archived.some((task) => task.id === a.id)).toBe(true);
        expect(archived.some((task) => task.id === b.id)).toBe(true);
    });

    it("restores and permanently deletes multiple archived guest tasks", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const boardId = board.id;
        const columnIds = board.columns.map((column) => column.id);
        const provider = resolveTasksProvider(true);

        const restoreA = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Restore A"
        );
        const restoreB = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Restore B"
        );
        const deleteA = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Delete A"
        );
        const deleteB = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Delete B"
        );

        await provider.archiveTaskRecords([
            restoreA.id,
            restoreB.id,
            deleteA.id,
            deleteB.id,
        ]);

        for (const taskId of [restoreA.id, restoreB.id]) {
            await provider.restoreTaskRecord(taskId, boardId);
        }
        for (const taskId of [deleteA.id, deleteB.id]) {
            await provider.deleteTaskRecord(taskId);
        }

        const boardTasks = await provider.fetchBoardTasks(boardId);
        expect(boardTasks.tasks.some((task) => task.id === restoreA.id)).toBe(
            true
        );
        expect(boardTasks.tasks.some((task) => task.id === restoreB.id)).toBe(
            true
        );
        expect(boardTasks.tasks.some((task) => task.id === deleteA.id)).toBe(
            false
        );
        expect(boardTasks.tasks.some((task) => task.id === deleteB.id)).toBe(
            false
        );

        const archived = await provider.fetchArchivedTasks(boardId);
        expect(archived.some((task) => task.id === restoreA.id)).toBe(false);
        expect(archived.some((task) => task.id === restoreB.id)).toBe(false);
        expect(archived.some((task) => task.id === deleteA.id)).toBe(false);
        expect(archived.some((task) => task.id === deleteB.id)).toBe(false);
        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === deleteA.id)
        ).toBe(false);
        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === deleteB.id)
        ).toBe(false);
    });

    it("archive / delete persisted archived task without Supabase", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const boardId = board.id;
        const columnIds = board.columns.map((column) => column.id);
        const provider = resolveTasksProvider(true);

        const created = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Archived then deleted"
        );
        await provider.archiveTaskRecord(created.id);
        await provider.deleteTaskRecord(created.id);

        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === created.id)
        ).toBe(false);
        const archived = await provider.fetchArchivedTasks(boardId);
        expect(archived.some((task) => task.id === created.id)).toBe(false);
    });

    it("archive / list archived / restore persist across refresh", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const boardId = board.id;
        const columnIds = board.columns.map((column) => column.id);
        const provider = resolveTasksProvider(true);

        const created = await provider.createTaskRecord(
            board.projectId,
            boardId,
            columnIds[0]!,
            "Task to archive"
        );

        await provider.archiveTaskRecord(created.id);

        const boardAfterArchive = await provider.fetchBoardTasks(boardId);
        expect(
            boardAfterArchive.tasks.some((task) => task.id === created.id)
        ).toBe(false);

        const archived = await provider.fetchArchivedTasks(boardId);
        expect(archived).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    archivedAt: expect.any(String),
                    id: created.id,
                    title: "Task to archive",
                }),
            ])
        );

        await provider.restoreTaskRecord(created.id, boardId);

        vi.resetModules();
        const refreshed = await import("@/features/guest-mode");
        const { resolveTasksProvider: resolveAgain } =
            await import("@/features/tasks/api/resolve-tasks-provider");
        const after = refreshed.getGuestSandbox()!;
        const task = after.tasks.find((item) => item.id === created.id);
        expect(task?.archivedAt).toBeUndefined();

        const boardCache = await resolveAgain(true).fetchBoardTasks(boardId);
        expect(boardCache.tasks.some((item) => item.id === created.id)).toBe(
            true
        );
        const stillArchived =
            await resolveAgain(true).fetchArchivedTasks(boardId);
        expect(stillArchived.some((item) => item.id === created.id)).toBe(
            false
        );
    });

    it("restores to the Backlog a Task archived with its Sprint by an older session", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");
        await startGuestSession();
        const task = getGuestSandbox()!.tasks.find(
            (item) => item.sprintId !== undefined && !item.parentId
        )!;
        updateGuestSandbox((sandbox) => {
            sandbox.tasks.find((item) => item.id === task.id)!.archivedAt =
                "2026-12-01T00:00:00.000Z";
        });

        await resolveTasksProvider(true).restoreTaskRecord(
            task.id,
            task.boardId
        );

        const restored = getGuestSandbox()!.tasks.find(
            (item) => item.id === task.id
        );
        expect(restored?.archivedAt).toBeUndefined();
        expect(restored?.sprintId).toBeUndefined();
    });

    it("updateTaskDetails gates Done by the columns of the Board the same patch moves the Task to", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");
        await startGuestSession();
        const board = getGuestSandbox()!.boards[0]!;
        const targetBoardId = crypto.randomUUID();
        updateGuestSandbox((sandbox) => {
            sandbox.boards.push({
                ...board,
                columns: [
                    {
                        id: "shipped",
                        isDone: true,
                        name: "Shipped",
                        position: 0,
                    },
                ],
                id: targetBoardId,
            });
        });
        const provider = resolveTasksProvider(true);
        const [blocker, blocked] = [
            await provider.createTaskRecord(
                board.projectId,
                board.id,
                board.columns[0]!.id,
                "Blocker"
            ),
            await provider.createTaskRecord(
                board.projectId,
                board.id,
                board.columns[0]!.id,
                "Blocked"
            ),
        ];
        await provider.createTaskLinkRecord(blocker.id, blocked.id, "blocks");

        await expect(
            provider.updateTaskDetails(blocked.id, {
                board_id: targetBoardId,
                status: "shipped",
            })
        ).rejects.toThrow("open blocker");
    });

    it("exposes createdAt on Board fetches for Created Board sort", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const boardId = getGuestSandbox()!.boards[0]!.id;
        const { tasks } =
            await resolveTasksProvider(true).fetchBoardTasks(boardId);

        expect(tasks.length).toBeGreaterThan(0);
        expect(
            tasks.every(
                (task) =>
                    typeof task.createdAt === "string" &&
                    task.createdAt.length > 0
            )
        ).toBe(true);
    });

    it("createSubtaskRecord creates a full Task on the Parent Task's Board", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find((task) => !task.parentId)!;
        const provider = resolveTasksProvider(true);
        const firstColumn = sandbox.boards.find(
            (board) => board.id === parent.boardId
        )!.columns[0]!;

        const created = await provider.createSubtaskRecord(
            parent.id,
            "Guest Subtask"
        );

        expect(created.parentId).toBe(parent.id);
        expect(created.parentKey).toBe(parent.key);
        expect(created.boardId).toBe(parent.boardId);
        expect(created.status).toBe(firstColumn.id);
        expect(created.title).toBe("Guest Subtask");

        const after = getGuestSandbox()!;
        const stored = after.tasks.find((task) => task.id === created.id);
        expect(stored?.parentId).toBe(parent.id);

        const parentActivity = after.activity.filter(
            (event) => event.taskId === parent.id
        );
        const childActivity = after.activity.filter(
            (event) => event.taskId === created.id
        );
        expect(
            parentActivity.some((event) =>
                event.metadata.changes.some(
                    (change) =>
                        change.field === "subtask" &&
                        (change.to as { key?: string }).key === created.key
                )
            )
        ).toBe(true);
        expect(
            childActivity.some((event) =>
                event.metadata.changes.some(
                    (change) =>
                        change.field === "parent" &&
                        (change.to as { key?: string }).key === parent.key
                )
            )
        ).toBe(true);
    });

    it("createSubtaskRecord joins the Parent Task's live Sprint when sprintId is omitted", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find(
            (task) => !task.parentId && task.sprintId
        )!;
        expect(parent.sprintId).toBeTruthy();

        const provider = resolveTasksProvider(true);
        const created = await provider.createSubtaskRecord(
            parent.id,
            "Sprint child"
        );

        expect(created.sprintId).toBe(parent.sprintId);
        expect(created.sprintPosition).toBeGreaterThanOrEqual(0);
    });

    it("createTaskRecord assigns the creator when the Board auto-assigns and the Team is solo", async () => {
        const { getGuestSandbox, GUEST_SEED_ACTOR_ID, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const provider = resolveTasksProvider(true);

        const unassigned = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "Unassigned by default"
        );
        expect(unassigned.assignee).toBeUndefined();

        const { updateGuestSandbox } = await import("@/features/guest-mode");
        updateGuestSandbox((current) => {
            const target = current.boards.find((item) => item.id === board.id);
            if (target) {
                target.autoAssignToCreator = true;
            }
        });

        const assigned = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "Auto-assigned"
        );
        expect(assigned.assignee?.id).toBe(GUEST_SEED_ACTOR_ID);
    });

    it("createTaskRecord applies priority and assigneeId overrides from quick-add", async () => {
        const { getGuestSandbox, GUEST_SEED_ACTOR_ID, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const provider = resolveTasksProvider(true);

        const high = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "High priority",
            "bug",
            undefined,
            { assigneeId: GUEST_SEED_ACTOR_ID, priority: "high" }
        );
        expect(high.type).toBe("bug");
        expect(high.priority).toBe("high");
        expect(high.assignee?.id).toBe(GUEST_SEED_ACTOR_ID);

        const cleared = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "Cleared meta",
            undefined,
            undefined,
            { assigneeId: null, priority: null }
        );
        expect(cleared.assignee).toBeUndefined();
        expect(cleared.priority).toBeUndefined();
    });

    it("createSubtaskRecord assigns the creator when the Board auto-assigns", async () => {
        const { getGuestSandbox, GUEST_SEED_ACTOR_ID, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find((task) => !task.parentId)!;
        const { updateGuestSandbox } = await import("@/features/guest-mode");
        updateGuestSandbox((current) => {
            const board = current.boards.find(
                (item) => item.id === parent.boardId
            );
            if (board) {
                board.autoAssignToCreator = true;
            }
        });

        const provider = resolveTasksProvider(true);
        const created = await provider.createSubtaskRecord(
            parent.id,
            "Auto-assigned Subtask"
        );
        expect(created.assignee?.id).toBe(GUEST_SEED_ACTOR_ID);
    });

    it("createSubtaskRecord without a type takes the Parent Task's Board default type", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const parent = getGuestSandbox()!.tasks.find((task) => !task.parentId)!;
        updateGuestSandbox((current) => {
            const board = current.boards.find(
                (item) => item.id === parent.boardId
            );
            if (board) {
                board.defaultTaskType = "bug";
            }
        });

        const provider = resolveTasksProvider(true);
        const created = await provider.createSubtaskRecord(
            parent.id,
            "Subtask without a type"
        );
        expect(created.type).toBe("bug");
    });

    it("restoreTaskRecord joins a Subtask to the Parent Task's live Sprint", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find(
            (task) =>
                !task.parentId &&
                task.sprintId &&
                sandbox.tasks.some((child) => child.parentId === task.id)
        )!;
        const child = sandbox.tasks.find(
            (task) => task.parentId === parent.id && !task.sprintId
        )!;
        expect(parent.sprintId).toBeTruthy();
        expect(child.archivedAt).toBeUndefined();

        const provider = resolveTasksProvider(true);
        await provider.archiveTaskRecord(child.id);
        await provider.restoreTaskRecord(child.id, child.boardId);

        const restored = getGuestSandbox()!.tasks.find(
            (task) => task.id === child.id
        );
        expect(restored?.archivedAt).toBeUndefined();
        expect(restored?.sprintId).toBe(parent.sprintId);
        expect(restored?.sprintPosition).toBeGreaterThanOrEqual(0);
    });

    it("createSubtaskRecord refuses making a Subtask into a Parent Task", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const parent = sandbox.tasks.find((task) => !task.parentId)!;
        const child = await provider.createSubtaskRecord(
            parent.id,
            "Nested attempt parent"
        );

        await expect(
            provider.createSubtaskRecord(child.id, "Nested child")
        ).rejects.toThrow("A Subtask cannot have Subtasks");
    });

    it("setTaskParent keeps the Task's status and Sprint on the Parent's Board", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const secondColumn = board.columns.toSorted(
            (left, right) => left.position - right.position
        )[1]!;
        const sprint = sandbox.sprints.find(
            (item) => item.boardId === board.id && item.state !== "closed"
        )!;
        const roots = sandbox.tasks.filter(
            (task) =>
                task.boardId === board.id &&
                !task.parentId &&
                !task.archivedAt &&
                task.type !== "epic" &&
                !sandbox.tasks.some((other) => other.parentId === task.id)
        );
        const [parent, child] = roots;
        updateGuestSandbox((current) => {
            const storedParent = current.tasks.find(
                (task) => task.id === parent!.id
            )!;
            delete storedParent.sprintId;
            delete storedParent.sprintPosition;
            const storedChild = current.tasks.find(
                (task) => task.id === child!.id
            )!;
            storedChild.status = secondColumn.id;
            storedChild.sprintId = sprint.id;
            storedChild.sprintPosition = 0;
        });

        const linked = await resolveTasksProvider(true).setTaskParent(
            child!.id,
            parent!.id
        );

        expect(linked.parentId).toBe(parent!.id);
        expect(linked.status).toBe(secondColumn.id);
        expect(linked.sprintId).toBe(sprint.id);
    });

    it("setTaskParent from another Board prefers the same column name over the same id", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const secondColumn = board.columns.toSorted(
            (left, right) => left.position - right.position
        )[1]!;
        const roots = sandbox.tasks.filter(
            (task) =>
                task.boardId === board.id &&
                !task.parentId &&
                !task.archivedAt &&
                task.type !== "epic" &&
                !sandbox.tasks.some((other) => other.parentId === task.id)
        );
        const [parent, child] = roots;
        const renamedBoardId = "guest-board-renamed";
        // The child's column id is renamed "Blocked" on the Parent's Board,
        // and a custom column carries the child's column name.
        updateGuestSandbox((current) => {
            current.boards.push({
                ...board,
                columns: [
                    { id: "todo", isDone: false, name: "To Do", position: 0 },
                    {
                        id: secondColumn.id,
                        isDone: false,
                        name: "Blocked",
                        position: 1,
                    },
                    {
                        id: "col_x",
                        isDone: false,
                        name: secondColumn.name,
                        position: 2,
                    },
                ],
                id: renamedBoardId,
                name: "Renamed Board",
                position: board.position + 1,
            });
            const storedParent = current.tasks.find(
                (task) => task.id === parent!.id
            )!;
            storedParent.boardId = renamedBoardId;
            storedParent.status = "todo";
            delete storedParent.sprintId;
            delete storedParent.sprintPosition;
            const storedChild = current.tasks.find(
                (task) => task.id === child!.id
            )!;
            storedChild.status = secondColumn.id;
        });

        const linked = await resolveTasksProvider(true).setTaskParent(
            child!.id,
            parent!.id
        );

        expect(linked.boardId).toBe(renamedBoardId);
        expect(linked.status).toBe("col_x");
    });

    it("clearTaskParent turns the Subtask into a root Task without deleting it", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find((task) => !task.parentId)!;
        const provider = resolveTasksProvider(true);
        const created = await provider.createSubtaskRecord(
            parent.id,
            "Soon a root"
        );

        const cleared = await provider.clearTaskParent(created.id);
        expect(cleared.parentId).toBeUndefined();
        expect(cleared.parentKey).toBeUndefined();
        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === created.id)
        ).toBe(true);

        vi.resetModules();
        const refreshed = await import("@/features/guest-mode");
        const { resolveTasksProvider: resolveAgain } =
            await import("@/features/tasks/api/resolve-tasks-provider");
        const after = refreshed.getGuestSandbox()!;
        const task = after.tasks.find((item) => item.id === created.id);
        expect(task?.parentId).toBeUndefined();

        const boardCache = await resolveAgain(true).fetchBoardTasks(
            parent.boardId
        );
        const listed = boardCache.tasks.find((item) => item.id === created.id);
        expect(listed?.parentId).toBeUndefined();
        expect(listed?.title).toBe("Soon a root");
    });

    it("refuses moving a Parent Task into Done while a Subtask is not Done", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find((task) =>
            sandbox.tasks.some(
                (child) =>
                    child.parentId === task.id &&
                    child.status !== "done" &&
                    child.archivedAt == undefined
            )
        )!;
        const board = sandbox.boards.find(
            (item) => item.id === parent.boardId
        )!;
        const doneColumn = board.columns.find((column) => column.isDone)!;
        const provider = resolveTasksProvider(true);

        await expect(
            provider.persistTaskMoves(parent.boardId, [
                { id: parent.id, position: 0, status: doneColumn.id },
            ])
        ).rejects.toThrow(
            "A Parent Task cannot enter Done while Subtasks are not Done"
        );

        expect(
            getGuestSandbox()!.tasks.find((task) => task.id === parent.id)
                ?.status
        ).toBe(parent.status);
    });

    it("refuses archive of a Parent Task while a Subtask is still active", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find((task) =>
            sandbox.tasks.some(
                (child) =>
                    child.parentId === task.id && child.archivedAt == undefined
            )
        )!;
        const provider = resolveTasksProvider(true);

        await expect(provider.archiveTaskRecords([parent.id])).rejects.toThrow(
            "A Parent Task cannot be archived while Subtasks are still active"
        );

        expect(
            getGuestSandbox()!.tasks.find((task) => task.id === parent.id)
                ?.archivedAt
        ).toBeUndefined();
    });

    it("archives a Parent Task together with its active Subtasks in one batch", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const columnIds = board.columns.map((column) => column.id);
        const provider = resolveTasksProvider(true);

        const parent = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Batch parent"
        );
        const child = await provider.createSubtaskRecord(
            parent.id,
            "Batch child"
        );

        const { archivedCount } = await provider.archiveTaskRecords([
            parent.id,
            child.id,
        ]);
        expect(archivedCount).toBe(2);

        const archived = await provider.fetchArchivedTasks(board.id);
        expect(archived.some((task) => task.id === parent.id)).toBe(true);
        expect(archived.some((task) => task.id === child.id)).toBe(true);
    });

    it("deletes archived Parent and Subtask when Subtasks are removed first", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const columnIds = board.columns.map((column) => column.id);
        const provider = resolveTasksProvider(true);

        const parent = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Delete parent"
        );
        const child = await provider.createSubtaskRecord(
            parent.id,
            "Delete child"
        );

        await provider.archiveTaskRecords([parent.id, child.id]);

        await expect(provider.deleteTaskRecord(parent.id)).rejects.toThrow(
            "A Parent Task cannot be deleted while Subtasks exist"
        );

        await provider.deleteTaskRecord(child.id);
        await provider.deleteTaskRecord(parent.id);

        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === parent.id)
        ).toBe(false);
        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === child.id)
        ).toBe(false);
    });

    it("refuses hard-delete of a Parent Task while a Subtask exists", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const parent = sandbox.tasks.find((task) =>
            sandbox.tasks.some((child) => child.parentId === task.id)
        )!;
        const provider = resolveTasksProvider(true);

        for (const child of sandbox.tasks.filter(
            (task) => task.parentId === parent.id
        )) {
            await provider.archiveTaskRecord(child.id);
        }

        await expect(provider.deleteTaskRecord(parent.id)).rejects.toThrow(
            "A Parent Task cannot be deleted while Subtasks exist"
        );

        expect(
            getGuestSandbox()!.tasks.some((task) => task.id === parent.id)
        ).toBe(true);
    });

    it("createTaskLinkRecord adds a relates to link both Tasks can see", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const board = sandbox.boards[0]!;
        const columnIds = board.columns.map((column) => column.id);
        const source = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Link source"
        );
        const target = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Link target"
        );

        await provider.createTaskLinkRecord(source.id, target.id, "relates_to");
        const updated = await provider.fetchTaskDetails(source.id);

        expect(updated?.relatedTasks).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    kind: "relates_to",
                    otherId: target.id,
                    otherKey: target.key,
                }),
            ])
        );

        const after = getGuestSandbox()!;
        expect(
            after.taskLinks.some(
                (link) =>
                    link.kind === "relates_to" &&
                    link.sourceTaskId === source.id &&
                    link.targetTaskId === target.id
            )
        ).toBe(true);

        const sourceActivity = after.activity.filter(
            (event) => event.taskId === source.id
        );
        const targetActivity = after.activity.filter(
            (event) => event.taskId === target.id
        );
        expect(
            sourceActivity.some((event) =>
                event.metadata.changes.some(
                    (change) =>
                        change.field === "task_link" &&
                        (change.to as { key?: string; kind?: string }).kind ===
                            "relates_to" &&
                        (change.to as { key?: string }).key === target.key
                )
            )
        ).toBe(true);
        expect(
            targetActivity.some((event) =>
                event.metadata.changes.some(
                    (change) =>
                        change.field === "task_link" &&
                        (change.to as { key?: string; kind?: string }).kind ===
                            "relates_to" &&
                        (change.to as { key?: string }).key === source.key
                )
            )
        ).toBe(true);
        expect(
            after.notifications.every(
                (row) => row.taskId !== source.id && row.taskId !== target.id
            )
        ).toBe(true);

        const listed = await provider.fetchBoardTasks(board.id);
        const listedSource = listed.tasks.find((task) => task.id === source.id);
        expect(listedSource).not.toHaveProperty("relatedTasks");
        expect(
            await hasRelatedTask(
                target.id,
                (peer) => peer.otherId === source.id
            )
        ).toBe(true);
    });

    it("deleteTaskLinkRecord removes the relates to link from the session", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const board = sandbox.boards[0]!;
        const columnIds = board.columns.map((column) => column.id);
        const source = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Unlink source"
        );
        const target = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Unlink target"
        );
        await provider.createTaskLinkRecord(source.id, target.id, "relates_to");
        const link = getGuestSandbox()!.taskLinks.find(
            (item) =>
                item.sourceTaskId === source.id &&
                item.targetTaskId === target.id
        )!;

        await provider.deleteTaskLinkRecord(link.id);

        const after = getGuestSandbox()!;
        expect(after.taskLinks.some((item) => item.id === link.id)).toBe(false);
        expect(
            await hasRelatedTask(
                source.id,
                (peer) => peer.otherId === target.id
            )
        ).toBeFalsy();
        expect(
            after.activity.some((event) =>
                event.metadata.changes.some(
                    (change) =>
                        change.field === "task_link" &&
                        change.to === null &&
                        (change.from as { key?: string }).key === target.key
                )
            )
        ).toBe(true);
    });

    it("createTaskLinkRecord refuses self, Parent↔Subtask, and cross-Project links", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const gitBoard = sandbox.boards.find(
            (board) => board.projectId === sandbox.projects[0]!.id
        )!;
        const otherProjectBoard = sandbox.boards.find(
            (board) => board.projectId !== gitBoard.projectId
        )!;
        const parent = sandbox.tasks.find(
            (task) =>
                task.projectId === gitBoard.projectId &&
                sandbox.tasks.some((child) => child.parentId === task.id)
        )!;
        const child = sandbox.tasks.find(
            (task) => task.parentId === parent.id
        )!;
        const foreign = sandbox.tasks.find(
            (task) => task.projectId === otherProjectBoard.projectId
        )!;

        await expect(
            provider.createTaskLinkRecord(parent.id, parent.id, "relates_to")
        ).rejects.toThrow("A Task cannot relate to itself");
        await expect(
            provider.createTaskLinkRecord(parent.id, child.id, "relates_to")
        ).rejects.toThrow(
            "A Task Link cannot connect a Parent Task and its own Subtask"
        );
        await expect(
            provider.createTaskLinkRecord(parent.id, foreign.id, "relates_to")
        ).rejects.toThrow("Task Links must stay inside the same Project");
    });

    it("createTaskLinkRecord allows relates to across Boards in the same Project", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const board = sandbox.boards[0]!;
        const extraBoardId = "b0000000-0000-4000-8000-000000000099";
        updateGuestSandbox((current) => {
            current.boards.push({
                allowedHeadPatterns: [],
                columns: board.columns.map((column) => ({ ...column })),
                defaultTaskType: "task",
                id: extraBoardId,
                isDevelopment: true,
                name: "Frontend",
                position: 1,
                projectId: board.projectId,
                repositoryBaseBranches: board.repositoryBaseBranches.map(
                    (entry) => ({ ...entry })
                ),
            });
        });

        const provider = resolveTasksProvider(true);
        const source = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "Same-project source"
        );
        const target = await provider.createTaskRecord(
            board.projectId,
            extraBoardId,
            board.columns[0]!.id,
            "Other-board target"
        );

        await provider.createTaskLinkRecord(source.id, target.id, "relates_to");
        expect(
            await hasRelatedTask(
                source.id,
                (peer) => peer.otherId === target.id
            )
        ).toBe(true);
    });

    it("moveTaskTreeToBoard moves a Task and leaves its Sprint", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const sourceBoard = sandbox.boards[0]!;
        const targetBoardId = "b0000000-0000-4000-8000-000000000098";
        updateGuestSandbox((current) => {
            current.boards.push({
                allowedHeadPatterns: [],
                columns: sourceBoard.columns.map((column) => ({ ...column })),
                defaultTaskType: "task",
                id: targetBoardId,
                isDevelopment: true,
                name: "Ops",
                position: 2,
                projectId: sourceBoard.projectId,
                repositoryBaseBranches: [],
            });
        });

        const provider = resolveTasksProvider(true);
        const created = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "in_progress",
            "Move me"
        );
        updateGuestSandbox((current) => {
            const stored = current.tasks.find((task) => task.id === created.id);
            if (stored) {
                stored.sprintId = "s0000000-0000-4000-8000-000000000001";
                stored.sprintPosition = 0;
            }
        });

        await provider.moveTaskTreeToBoard({
            subtasks: [],
            targetBoardId,
            targetSprintId: null,
            targetStatus: "todo",
            taskId: created.id,
        });

        const sourceTasks = await provider.fetchBoardTasks(sourceBoard.id);
        expect(sourceTasks.tasks.some((task) => task.id === created.id)).toBe(
            false
        );

        const targetTasks = await provider.fetchBoardTasks(targetBoardId);
        const moved = targetTasks.tasks.find((task) => task.id === created.id);
        expect(moved?.boardId).toBe(targetBoardId);
        expect(moved?.status).toBe("todo");
        expect(moved?.sprintId).toBeUndefined();
    });

    it("moveTaskTreeToBoard moves Subtasks with the Parent Task", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const sourceBoard = sandbox.boards[0]!;
        const targetBoardId = "b0000000-0000-4000-8000-000000000097";
        updateGuestSandbox((current) => {
            current.boards.push({
                allowedHeadPatterns: [],
                columns: sourceBoard.columns.map((column) => ({ ...column })),
                defaultTaskType: "task",
                id: targetBoardId,
                isDevelopment: true,
                name: "Platform",
                position: 3,
                projectId: sourceBoard.projectId,
                repositoryBaseBranches: [],
            });
        });

        const provider = resolveTasksProvider(true);
        const parent = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Parent"
        );
        const child = await provider.createSubtaskRecord(
            parent.id,
            "Child",
            "task"
        );

        await provider.moveTaskTreeToBoard({
            subtasks: [{ status: "todo", taskId: child.id }],
            targetBoardId,
            targetSprintId: null,
            targetStatus: "in_progress",
            taskId: parent.id,
        });

        const targetTasks = await provider.fetchBoardTasks(targetBoardId);
        expect(targetTasks.tasks.some((task) => task.id === parent.id)).toBe(
            true
        );
        expect(targetTasks.tasks.some((task) => task.id === child.id)).toBe(
            true
        );
    });

    it("moveTaskTreeToBoard puts the Parent Task and its Subtasks into a Sprint on the target Board", async () => {
        const { provider, sourceBoard, targetBoardId, targetSprintId } =
            await setUpBoardWithSprint("draft");
        const parent = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Parent"
        );
        const child = await provider.createSubtaskRecord(parent.id, "Child");

        await provider.moveTaskTreeToBoard({
            subtasks: [{ status: "todo", taskId: child.id }],
            targetBoardId,
            targetSprintId,
            targetStatus: "in_progress",
            taskId: parent.id,
        });

        const target = await provider.fetchBoardTasks(targetBoardId);
        const movedParent = target.tasks.find((task) => task.id === parent.id);
        const movedChild = target.tasks.find((task) => task.id === child.id);
        expect(movedParent?.status).toBe("in_progress");
        expect(movedChild?.status).toBe("todo");
        expect(movedParent?.sprintId).toBe(targetSprintId);
        expect(movedChild?.sprintId).toBe(targetSprintId);
    });

    it("moveTaskTreeToBoard into a Sprint that is no longer open moves nothing", async () => {
        const { provider, sourceBoard, targetBoardId, targetSprintId } =
            await setUpBoardWithSprint("closed");
        const parent = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Parent"
        );
        const child = await provider.createSubtaskRecord(parent.id, "Child");

        await expect(
            provider.moveTaskTreeToBoard({
                subtasks: [{ status: "todo", taskId: child.id }],
                targetBoardId,
                targetSprintId,
                targetStatus: "todo",
                taskId: parent.id,
            })
        ).rejects.toThrow(
            "Target Sprint must be a Draft or Active Sprint on the destination Board"
        );

        const source = await provider.fetchBoardTasks(sourceBoard.id);
        expect(
            source.tasks.filter(
                (task) => task.id === parent.id || task.id === child.id
            )
        ).toHaveLength(2);
        const target = await provider.fetchBoardTasks(targetBoardId);
        expect(target.tasks).toHaveLength(0);
    });

    it("moveTaskTreeToBoard refuses a Subtask listed twice and an archived Subtask", async () => {
        const { provider, sourceBoard, targetBoardId } =
            await setUpBoardWithSprint("draft");
        const parent = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Parent"
        );
        const child = await provider.createSubtaskRecord(parent.id, "Child");
        const move = (subtasks: Array<{ status: "todo"; taskId: string }>) =>
            provider.moveTaskTreeToBoard({
                subtasks,
                targetBoardId,
                targetSprintId: null,
                targetStatus: "todo",
                taskId: parent.id,
            });

        await expect(
            move([
                { status: "todo", taskId: child.id },
                { status: "todo", taskId: child.id },
            ])
        ).rejects.toThrow("A Task is listed more than once");

        await provider.archiveTaskRecords([child.id]);
        await expect(
            move([{ status: "todo", taskId: child.id }])
        ).rejects.toThrow("Task is not a Subtask of this Task");
    });

    it("moveTaskTreeToBoard refuses an archived Task", async () => {
        const { provider, sourceBoard, targetBoardId } =
            await setUpBoardWithSprint("draft");
        const archived = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Archived"
        );
        await provider.archiveTaskRecords([archived.id]);

        await expect(
            provider.moveTaskTreeToBoard({
                subtasks: [],
                targetBoardId,
                targetSprintId: null,
                targetStatus: "todo",
                taskId: archived.id,
            })
        ).rejects.toThrow("Task not found");
    });

    it("moveTaskTreeToBoard refuses a Board in another Project", async () => {
        const { getGuestSandbox, updateGuestSandbox } =
            await import("@/features/guest-mode");
        const { provider, sourceBoard } = await setUpBoardWithSprint("draft");
        const otherBoardId = "b0000000-0000-4000-8000-000000000094";
        updateGuestSandbox((current) => {
            current.boards.push({
                allowedHeadPatterns: [],
                columns: sourceBoard.columns.map((column) => ({ ...column })),
                defaultTaskType: "task",
                id: otherBoardId,
                isDevelopment: true,
                name: "Elsewhere",
                position: 6,
                projectId: "p0000000-0000-4000-8000-000000000094",
                repositoryBaseBranches: [],
            });
        });
        const task = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Stays in its Project"
        );

        await expect(
            provider.moveTaskTreeToBoard({
                subtasks: [],
                targetBoardId: otherBoardId,
                targetSprintId: null,
                targetStatus: "todo",
                taskId: task.id,
            })
        ).rejects.toThrow("Target Board not found");
        expect(
            getGuestSandbox()!.tasks.find((item) => item.id === task.id)
                ?.boardId
        ).toBe(sourceBoard.id);
    });

    it("moveTaskTreeToBoard refuses a list that leaves out a Subtask on the source Board", async () => {
        const { provider, sourceBoard, targetBoardId } =
            await setUpBoardWithSprint("draft");
        const parent = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Parent"
        );
        const listed = await provider.createSubtaskRecord(parent.id, "Listed");
        const left = await provider.createSubtaskRecord(parent.id, "Left out");

        await expect(
            provider.moveTaskTreeToBoard({
                subtasks: [{ status: "todo", taskId: listed.id }],
                targetBoardId,
                targetSprintId: null,
                targetStatus: "todo",
                taskId: parent.id,
            })
        ).rejects.toThrow(
            "Every Subtask on the source Board must move with the Task"
        );

        const source = await provider.fetchBoardTasks(sourceBoard.id);
        const onSource = new Set(source.tasks.map((task) => task.id));
        for (const id of [left.id, listed.id, parent.id]) {
            expect(onSource.has(id)).toBe(true);
        }
    });

    it("moveTaskTreeToBoard does not need a Subtask already on another Board", async () => {
        const { updateGuestSandbox } = await import("@/features/guest-mode");
        const { provider, sourceBoard, targetBoardId } =
            await setUpBoardWithSprint("draft");
        const parent = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Parent"
        );
        const elsewhere = await provider.createSubtaskRecord(
            parent.id,
            "Already moved"
        );
        updateGuestSandbox((current) => {
            const stored = current.tasks.find(
                (task) => task.id === elsewhere.id
            );
            if (stored) stored.boardId = targetBoardId;
        });

        await provider.moveTaskTreeToBoard({
            subtasks: [],
            targetBoardId,
            targetSprintId: null,
            targetStatus: "todo",
            taskId: parent.id,
        });

        const target = await provider.fetchBoardTasks(targetBoardId);
        expect(target.tasks.some((task) => task.id === parent.id)).toBe(true);
    });

    it("keeps a blocks Task Link after the blocker moves to another Board", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const sourceBoard = sandbox.boards[0]!;
        const targetBoardId = "b0000000-0000-4000-8000-000000000096";
        updateGuestSandbox((current) => {
            current.boards.push({
                allowedHeadPatterns: [],
                columns: sourceBoard.columns.map((column) => ({ ...column })),
                defaultTaskType: "task",
                id: targetBoardId,
                isDevelopment: true,
                name: "Support",
                position: 4,
                projectId: sourceBoard.projectId,
                repositoryBaseBranches: [],
            });
        });

        const provider = resolveTasksProvider(true);
        const blocker = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Blocker"
        );
        const blocked = await provider.createTaskRecord(
            sourceBoard.projectId,
            sourceBoard.id,
            "todo",
            "Blocked"
        );
        await provider.createTaskLinkRecord(blocker.id, blocked.id, "blocks");

        await provider.moveTaskTreeToBoard({
            subtasks: [],
            targetBoardId,
            targetSprintId: null,
            targetStatus: "todo",
            taskId: blocker.id,
        });

        const listed = await provider.fetchBoardTasks(sourceBoard.id);
        const listedBlocked = listed.tasks.find(
            (task) => task.id === blocked.id
        );
        expect(listedBlocked?.hasOpenBlocker).toBe(true);
        expect(listedBlocked?.blockerIds).toEqual([blocker.id]);
        expect(
            await hasRelatedTask(
                blocked.id,
                (peer) =>
                    peer.kind === "blocks" &&
                    peer.direction === "incoming" &&
                    peer.otherId === blocker.id
            )
        ).toBe(true);

        const doneColumn = sourceBoard.columns.find((column) => column.isDone);
        await expect(
            provider.updateTaskRecord(blocked.id, {
                status: doneColumn!.id,
            })
        ).rejects.toThrow(
            "A Task cannot enter Done while an open blocker exists"
        );
    });

    it("lists a blocker only while it is open, as the server does", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const board = getGuestSandbox()!.boards[0]!;
        const provider = resolveTasksProvider(true);
        const create = (title: string) =>
            provider.createTaskRecord(board.projectId, board.id, "todo", title);
        const blocker = await create("Blocker");
        const blocked = await create("Blocked");
        await provider.createTaskLinkRecord(blocker.id, blocked.id, "blocks");
        const listedBlockers = async () => {
            const { tasks } = await provider.fetchBoardTasks(board.id);
            return tasks.find((task) => task.id === blocked.id)?.blockerIds;
        };
        expect(await listedBlockers()).toEqual([blocker.id]);

        const doneColumn = board.columns.find((column) => column.isDone);
        await provider.updateTaskRecord(blocker.id, { status: doneColumn!.id });

        expect(await listedBlockers()).toBeUndefined();
    });

    it("createTaskLinkRecord adds a blocks link and refuses a cycle", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const board = sandbox.boards[0]!;
        const columnIds = board.columns.map((column) => column.id);
        const source = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Blocker"
        );
        const target = await provider.createTaskRecord(
            board.projectId,
            board.id,
            columnIds[0]!,
            "Blocked"
        );

        await provider.createTaskLinkRecord(source.id, target.id, "blocks");
        expect(
            await hasRelatedTask(
                source.id,
                (peer) =>
                    peer.kind === "blocks" &&
                    peer.direction === "outgoing" &&
                    peer.otherId === target.id
            )
        ).toBe(true);

        const listed = await provider.fetchBoardTasks(board.id);
        const listedTarget = listed.tasks.find((task) => task.id === target.id);
        expect(listedTarget?.hasOpenBlocker).toBe(true);
        expect(listedTarget?.blockerIds).toEqual([source.id]);

        await expect(
            provider.createTaskLinkRecord(target.id, source.id, "blocks")
        ).rejects.toThrow("A cyclic blocks chain is not allowed");

        expect(
            getGuestSandbox()!.notifications.every(
                (row) => row.taskId !== source.id && row.taskId !== target.id
            )
        ).toBe(true);
    });

    it("refuses moving a blocked Task into Done and allows in-progress", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const blocked = sandbox.tasks.find((task) =>
            sandbox.taskLinks.some(
                (link) =>
                    link.kind === "blocks" && link.targetTaskId === task.id
            )
        )!;
        const board = sandbox.boards.find(
            (item) => item.id === blocked.boardId
        )!;
        const doneColumn = board.columns.find((column) => column.isDone)!;
        const inProgress = board.columns.find(
            (column) => !column.isDone && column.id !== blocked.status
        )!;

        await expect(
            provider.persistTaskMoves(blocked.boardId, [
                { id: blocked.id, position: 0, status: doneColumn.id },
            ])
        ).rejects.toThrow(
            "A Task cannot enter Done while an open blocker exists"
        );

        await provider.persistTaskMoves(blocked.boardId, [
            { id: blocked.id, position: 0, status: inProgress.id },
        ]);
        expect(
            getGuestSandbox()!.tasks.find((task) => task.id === blocked.id)
                ?.status
        ).toBe(inProgress.id);
    });
});

describe("guest tasks provider renumbered Tasks (#424)", () => {
    it("moves a renumbered Task only while it still has the expected status, never writing it", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const [still, movedAway] = sandbox.tasks.filter(
            (task) => task.archivedAt == undefined && task.type !== "epic"
        );
        const board = sandbox.boards.find(
            (item) => item.id === movedAway!.boardId
        )!;
        const otherColumn = board.columns.find(
            (column) => column.id !== movedAway!.status
        )!;
        const find = (id: string) =>
            getGuestSandbox()!.tasks.find((task) => task.id === id)!;
        const movedAwayBefore = find(movedAway!.id);

        await provider.persistTaskMoves(still!.boardId, [
            {
                id: still!.id,
                keepStatus: true,
                position: 41,
                status: still!.status,
            },
        ]);
        await provider.persistTaskMoves(movedAway!.boardId, [
            {
                id: movedAway!.id,
                keepStatus: true,
                position: 42,
                status: otherColumn.id,
            },
        ]);

        expect(find(still!.id).position).toBe(41);
        expect(find(still!.id).status).toBe(still!.status);
        expect(find(movedAway!.id).status).toBe(movedAwayBefore.status);
        expect(find(movedAway!.id).position).toBe(movedAwayBefore.position);
    });
});

describe("guest tasks provider Team Tasks", () => {
    it("lists active non-Epic Tasks of every Project in the Team with names", async () => {
        const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const seeded = getGuestSandbox()!;
        const team = seeded.teams[0]!;
        const archived = seeded.tasks.find((task) => task.type !== "epic")!;
        updateGuestSandbox((sandbox) => {
            sandbox.tasks.find((task) => task.id === archived.id)!.archivedAt =
                "2026-08-01T00:00:00.000Z";
        });

        const sandbox = getGuestSandbox()!;
        const teamProjectIds = new Set(
            sandbox.projects
                .filter((project) => project.teamId === team.id)
                .map((project) => project.id)
        );
        const expected = sandbox.tasks.filter(
            (task) =>
                teamProjectIds.has(task.projectId) &&
                task.type !== "epic" &&
                !task.archivedAt
        );
        expect(teamProjectIds.size).toBeGreaterThan(1);

        const rows = await guestTasksProvider.fetchTeamTasks(team.id);

        expect(rows.map((row) => row.id).toSorted()).toEqual(
            expected.map((task) => task.id).toSorted()
        );
        expect(new Set(rows.map((row) => row.projectId))).toEqual(
            teamProjectIds
        );
        expect(rows.some((row) => row.id === archived.id)).toBe(false);

        for (const row of rows) {
            const board = sandbox.boards.find(
                (item) => item.id === row.boardId
            )!;
            const column = board.columns.find(
                (item) => item.id === row.status
            )!;
            expect(row.boardName).toBe(board.name);
            expect(row.statusName).toBe(column.name);
            expect(row.isDone).toBe(column.isDone);
            expect(row.projectName).toBe(
                sandbox.projects.find((item) => item.id === row.projectId)!.name
            );
        }
    });

    it("returns nothing for a Team outside the sandbox", async () => {
        const { startGuestSession } = await import("@/features/guest-mode");

        await startGuestSession();

        expect(await guestTasksProvider.fetchTeamTasks("other-team")).toEqual(
            []
        );
    });
});

/** A second Board (same columns as the first) holding one Sprint. */
async function setUpBoardWithSprint(state: "closed" | "draft") {
    const { getGuestSandbox, startGuestSession, updateGuestSandbox } =
        await import("@/features/guest-mode");

    await startGuestSession();
    const sourceBoard = getGuestSandbox()!.boards[0]!;
    const targetBoardId = "b0000000-0000-4000-8000-000000000095";
    const targetSprintId = "s0000000-0000-4000-8000-000000000095";
    updateGuestSandbox((current) => {
        current.boards.push({
            allowedHeadPatterns: [],
            columns: sourceBoard.columns.map((column) => ({ ...column })),
            defaultTaskType: "task",
            id: targetBoardId,
            isDevelopment: true,
            name: "Sprinting",
            position: 5,
            projectId: sourceBoard.projectId,
            repositoryBaseBranches: [],
        });
        current.sprints.push({
            boardId: targetBoardId,
            committedTaskIds: [],
            completedTaskIds: [],
            createdAt: "2026-12-01T00:00:00.000Z",
            id: targetSprintId,
            name: "Target Sprint",
            projectId: sourceBoard.projectId,
            state,
        });
    });

    return {
        provider: resolveTasksProvider(true),
        sourceBoard,
        targetBoardId,
        targetSprintId,
    };
}

describe("guest Task lists and details (#426)", () => {
    it("lists carry no Description; the drawer reads it by id", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const board = sandbox.boards[0]!;
        const created = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "Has a body"
        );
        await provider.updateTaskDetails(created.id, {
            description: "<p>Body</p>",
        });

        const listed = await provider.fetchBoardTasks(board.id);
        const projectListed = await provider.fetchProjectTasks(board.projectId);
        const listedTask = listed.tasks.find((task) => task.id === created.id);
        expect(listedTask).toBeDefined();
        expect(listedTask).not.toHaveProperty("description");
        expect(
            projectListed.find((task) => task.id === created.id)
        ).not.toHaveProperty("description");
        expect(await provider.fetchTaskDetails(created.id)).toEqual({
            description: "<p>Body</p>",
            id: created.id,
            relatedTasks: [],
        });
        expect(await provider.fetchTaskDetails("missing")).toBeNull();
    });

    it("finds a Task by key, archived included, any case", async () => {
        const { getGuestSandbox, startGuestSession } =
            await import("@/features/guest-mode");

        await startGuestSession();
        const sandbox = getGuestSandbox()!;
        const provider = resolveTasksProvider(true);
        const board = sandbox.boards[0]!;
        const created = await provider.createTaskRecord(
            board.projectId,
            board.id,
            board.columns[0]!.id,
            "Archived soon"
        );
        await provider.archiveTaskRecord(created.id);

        const match = await provider.fetchTaskByKey(
            board.projectId,
            ` ${created.key.toLowerCase()} `
        );

        expect(match).toEqual({
            archivedAt: expect.any(String),
            boardId: board.id,
            id: created.id,
            key: created.key,
        });
        expect(
            await provider.fetchTaskByKey(board.projectId, "TASK-99999")
        ).toBeNull();
    });
});
