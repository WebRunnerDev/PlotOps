// A List bulk action through the Guest sandbox: the same providers and Done
// gates a single edit in the Task panel goes through.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GuestSandbox, GuestTask } from "@/features/guest-mode";
import type {
    ListBulkAction,
    ListBulkResult,
} from "@/widgets/list-page/lib/list-bulk-action";

const PROJECT = "p-bulk";
const BOARD = "b-main";
const SPRINT = "s-draft";
const LABEL = "l-api";
const OWNER = { id: "u-owner", name: "Olga Owner" };

const CONTEXT = {
    columnsByBoardId: new Map([
        [
            BOARD,
            [
                { id: "todo", isDone: false, name: "To Do" },
                { id: "done", isDone: true, name: "Done" },
            ],
        ],
    ]),
    sprintBoardIds: new Map([[SPRINT, BOARD]]),
};

/**
 * Run `action` on the List rows with these ids; what it did, by key.
 * `meanwhile` changes the sandbox after the List read its rows, as another
 * person's edit would; `afterFirstWrite` does so once the first Task's write
 * has finished; `beforeRead` sets up the sandbox before the List reads it.
 */
async function bulk(
    action: ListBulkAction,
    ids: string[],
    meanwhile?: (sandbox: GuestSandbox) => void,
    afterFirstWrite?: (sandbox: GuestSandbox) => void,
    beforeRead?: (sandbox: GuestSandbox) => void
) {
    const guestMode = await import("@/features/guest-mode");
    await guestMode.startGuestSession();
    guestMode.updateGuestSandbox(writeFixture);
    if (beforeRead) guestMode.updateGuestSandbox(beforeRead);
    const { resolveListProvider } =
        await import("@/features/list/api/resolve-list-provider");
    const { DEFAULT_LIST_QUERY } = await import("@/features/list");
    const { applyListBulkAction, undoListBulkAction } =
        await import("@/widgets/list-page/model/use-list-bulk-actions");
    const page = await resolveListProvider(true).fetchListPage({
        limit: 50,
        offset: 0,
        projectId: PROJECT,
        // Done Tasks too: a move out of Done starts from one.
        query: { ...DEFAULT_LIST_QUERY, conditions: [] },
        today: "2026-12-17",
    });
    if (meanwhile) guestMode.updateGuestSandbox(meanwhile);
    let reports = 0;
    const result = await applyListBulkAction({
        action,
        context: CONTEXT,
        guest: true,
        // The first report comes before any write, the second after one.
        onProgress: () => {
            reports += 1;
            if (reports === 2 && afterFirstWrite) {
                guestMode.updateGuestSandbox(afterFirstWrite);
            }
        },
        projectId: PROJECT,
        tasks: page.tasks.filter((row) => ids.includes(row.id)),
    });
    return {
        ...outcome(result, guestMode.getGuestSandbox()?.tasks ?? []),
        /** Undo this run; `meanwhile` changes the sandbox first. */
        undo: async (meanwhile?: (sandbox: GuestSandbox) => void) => {
            if (meanwhile) guestMode.updateGuestSandbox(meanwhile);
            const undone = await undoListBulkAction({
                guest: true,
                projectId: PROJECT,
                reverts: result.undo,
            });
            return outcome(undone, guestMode.getGuestSandbox()?.tasks ?? []);
        },
    };
}

/** Set a Task's fields in the sandbox, as another person's edit would. */
function edit(id: string, fields: Partial<GuestTask>) {
    return (sandbox: GuestSandbox) => {
        const row = sandbox.tasks.find((item) => item.id === id);
        if (row) Object.assign(row, fields);
    };
}

/** What a run did, by key, and the sandbox's Tasks after it. */
function outcome(result: ListBulkResult, tasks: GuestTask[]) {
    return {
        changed: result.changed.map((row) => row.key).toSorted(),
        skipped: result.skipped
            .map((item) => `${item.task.key} ${item.reason}`)
            .toSorted(),
        task: (id: string) => tasks.find((item) => item.id === id),
        unchanged: result.unchanged.map((row) => row.key).toSorted(),
    };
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
}

function task(
    fields: Partial<GuestTask> & Pick<GuestTask, "id" | "key" | "title">
): GuestTask {
    return {
        author: OWNER,
        boardId: BOARD,
        createdAt: "2026-12-01T10:00:00.000Z",
        position: 0,
        priority: "medium",
        projectId: PROJECT,
        status: "todo",
        type: "task",
        ...fields,
    };
}

function writeFixture(sandbox: GuestSandbox) {
    sandbox.boards.push({
        allowedHeadPatterns: [],
        columns: [
            { id: "todo", isDone: false, name: "To Do", position: 0 },
            { id: "done", isDone: true, name: "Done", position: 1 },
        ],
        defaultTaskType: "task",
        id: BOARD,
        name: "Main",
        position: 0,
        projectId: PROJECT,
        repositoryBaseBranches: [],
    });
    sandbox.sprints.push({
        boardId: BOARD,
        committedTaskIds: [],
        completedTaskIds: [],
        createdAt: "2026-12-01T10:00:00.000Z",
        id: SPRINT,
        name: "Sprint 1",
        projectId: PROJECT,
        state: "draft",
    });
    sandbox.labels.push({
        color: "blue",
        id: LABEL,
        name: "api",
        projectId: PROJECT,
    });
    sandbox.tasks.push(
        task({ id: "parent", key: "TASK-1", title: "Parent with its Subtask" }),
        task({
            id: "subtask",
            key: "TASK-2",
            parentId: "parent",
            title: "Subtask selected too",
        }),
        task({ id: "lonely", key: "TASK-3", title: "Parent left alone" }),
        task({
            id: "open-subtask",
            key: "TASK-4",
            parentId: "lonely",
            title: "Subtask not selected",
        }),
        task({ id: "blocker", key: "TASK-5", title: "Open blocker" }),
        task({ id: "blocked", key: "TASK-6", title: "Blocked" }),
        task({
            id: "in-sprint",
            key: "TASK-7",
            sprintId: SPRINT,
            sprintPosition: 4,
            title: "Already in the Sprint",
        }),
        task({
            id: "labelled",
            key: "TASK-8",
            labelIds: ["l-own"],
            title: "Labelled",
        })
    );
    sandbox.taskLinks.push({
        id: "link-1",
        kind: "blocks",
        sourceTaskId: "blocker",
        targetTaskId: "blocked",
    });
}

beforeEach(() => {
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("List bulk action in Guest Mode", () => {
    it("moves a Parent Task to Done with its selected Subtask and skips the Tasks the Done gates refuse", async () => {
        const result = await bulk({ columnName: "Done", kind: "column" }, [
            "parent",
            "subtask",
            "lonely",
            "blocked",
        ]);
        expect(result.changed).toEqual(["TASK-1", "TASK-2"]);
        expect(result.skipped).toEqual([
            "TASK-3 subtasksNotDone",
            "TASK-6 openBlocker",
        ]);
        expect(result.task("lonely")?.status).toBe("todo");
        expect(result.task("blocked")?.status).toBe("todo");
    });

    it("adds a Label and keeps each Task's own", async () => {
        const result = await bulk({ kind: "addLabel", labelId: LABEL }, [
            "labelled",
            "blocker",
        ]);
        expect(result.task("labelled")?.labelIds).toEqual(["l-own", LABEL]);
        expect(result.task("blocker")?.labelIds).toEqual([LABEL]);
    });

    it("keeps a Label added after the List read the row", async () => {
        const result = await bulk(
            { kind: "removeLabel", labelId: "l-own" },
            ["labelled"],
            edit("labelled", { labelIds: ["l-own", "l-late"] })
        );
        expect(result.task("labelled")?.labelIds).toEqual(["l-late"]);
    });

    it("keeps a Label added to a later Task while the action runs", async () => {
        const result = await bulk(
            { kind: "addLabel", labelId: LABEL },
            ["blocker", "labelled"],
            undefined,
            edit("labelled", { labelIds: ["l-own", "l-late"] })
        );
        expect(result.task("labelled")?.labelIds).toEqual([
            "l-own",
            "l-late",
            LABEL,
        ]);
    });

    it("counts a Task that got the Label after the List read it as already set", async () => {
        const result = await bulk(
            { kind: "addLabel", labelId: LABEL },
            ["labelled"],
            edit("labelled", { labelIds: ["l-own", LABEL] })
        );
        expect(result.unchanged).toEqual(["TASK-8"]);
        expect(result.changed).toEqual([]);
    });

    it("counts a Task that lost the Label after the List read it as already set", async () => {
        const result = await bulk(
            { kind: "removeLabel", labelId: "l-own" },
            ["labelled"],
            edit("labelled", { labelIds: [] })
        );
        expect(result.unchanged).toEqual(["TASK-8"]);
        expect(result.changed).toEqual([]);
    });

    it("puts Tasks at the end of the Sprint", async () => {
        const result = await bulk({ kind: "sprint", sprintId: SPRINT }, [
            "blocker",
            "blocked",
        ]);
        const rows = ["blocker", "blocked"].map((id) => result.task(id));
        expect(rows.map((row) => row?.sprintId)).toEqual([SPRINT, SPRINT]);
        // After TASK-7 at 4, in the List's order.
        expect(rows.map((row) => row?.sprintPosition).toSorted()).toEqual([
            5, 6,
        ]);
    });

    it("leaves a Task put in the Sprint after the List read it at its place", async () => {
        const result = await bulk(
            { kind: "sprint", sprintId: SPRINT },
            ["blocker", "blocked"],
            edit("blocker", { sprintId: SPRINT, sprintPosition: 2 })
        );
        expect(result.unchanged).toEqual(["TASK-5"]);
        expect(result.task("blocker")?.sprintPosition).toBe(2);
        expect(result.task("blocked")?.sprintPosition).toBe(5);
    });

    it("counts a Task archived after the List read it as already archived", async () => {
        const result = await bulk(
            { kind: "archive" },
            ["blocker", "blocked"],
            edit("blocker", { archivedAt: "2026-12-17T09:00:00.000Z" })
        );
        expect(result.changed).toEqual(["TASK-6"]);
        expect(result.unchanged).toEqual(["TASK-5"]);
    });

    it("archives a Parent Task after its selected Subtask", async () => {
        const result = await bulk({ kind: "archive" }, [
            "parent",
            "subtask",
            "lonely",
        ]);
        expect(result.changed).toEqual(["TASK-1", "TASK-2"]);
        expect(result.skipped).toEqual(["TASK-3 subtasksActive"]);
    });
});

describe("Undo of a List bulk edit in Guest Mode", () => {
    it("puts back each Task's own previous Priority", async () => {
        const run = await bulk(
            { kind: "priority", priority: "urgent" },
            ["blocker", "blocked"],
            undefined,
            undefined,
            edit("blocked", { priority: "low" })
        );
        const undone = await run.undo();
        expect(undone.changed).toEqual(["TASK-5", "TASK-6"]);
        expect(undone.task("blocker")?.priority).toBe("medium");
        expect(undone.task("blocked")?.priority).toBe("low");
    });

    it("skips a Task whose Priority someone changed after the run and puts back the rest", async () => {
        const run = await bulk({ kind: "priority", priority: "urgent" }, [
            "blocker",
            "blocked",
        ]);
        const undone = await run.undo(edit("blocked", { priority: "high" }));
        expect(undone.changed).toEqual(["TASK-5"]);
        expect(undone.skipped).toEqual(["TASK-6 changedSince"]);
        expect(undone.task("blocked")?.priority).toBe("high");
    });

    it("takes a Label off only the Tasks the run added it to", async () => {
        const run = await bulk(
            { kind: "addLabel", labelId: LABEL },
            ["blocker", "labelled"],
            edit("labelled", { labelIds: ["l-own", LABEL] })
        );
        const undone = await run.undo();
        expect(undone.changed).toEqual(["TASK-5"]);
        expect(undone.task("blocker")?.labelIds ?? []).toEqual([]);
        expect(undone.task("labelled")?.labelIds).toEqual(["l-own", LABEL]);
    });

    it("skips a Task whose added Label someone took off after the run", async () => {
        const run = await bulk({ kind: "addLabel", labelId: LABEL }, [
            "blocker",
        ]);
        const undone = await run.undo(edit("blocker", { labelIds: [] }));
        expect(undone.skipped).toEqual(["TASK-5 changedSince"]);
    });

    it("returns a Task moved to the Backlog to its place in its previous Sprint", async () => {
        const run = await bulk({ kind: "sprint", sprintId: null }, [
            "in-sprint",
        ]);
        expect(run.task("in-sprint")?.sprintId).toBeUndefined();
        const undone = await run.undo();
        expect(undone.task("in-sprint")?.sprintId).toBe(SPRINT);
        expect(undone.task("in-sprint")?.sprintPosition).toBe(4);
    });

    it("returns a Task put in a Sprint to the Backlog", async () => {
        const run = await bulk({ kind: "sprint", sprintId: SPRINT }, [
            "blocker",
        ]);
        const undone = await run.undo();
        expect(undone.changed).toEqual(["TASK-5"]);
        expect(undone.task("blocker")?.sprintId).toBeUndefined();
    });

    it("moves a Parent Task and its Subtask back into Done", async () => {
        const run = await bulk(
            { columnName: "To Do", kind: "column" },
            ["parent", "subtask"],
            undefined,
            undefined,
            (sandbox) => {
                edit("parent", { status: "done" })(sandbox);
                edit("subtask", { status: "done" })(sandbox);
            }
        );
        expect(run.changed).toEqual(["TASK-1", "TASK-2"]);
        const undone = await run.undo();
        expect(undone.skipped).toEqual([]);
        expect(undone.task("parent")?.status).toBe("done");
        expect(undone.task("subtask")?.status).toBe("done");
    });

    it("skips a Task archived after the run", async () => {
        const run = await bulk({ kind: "priority", priority: "urgent" }, [
            "blocker",
        ]);
        const undone = await run.undo(
            edit("blocker", { archivedAt: "2026-12-17T09:00:00.000Z" })
        );
        expect(undone.skipped).toEqual(["TASK-5 archived"]);
    });
});
