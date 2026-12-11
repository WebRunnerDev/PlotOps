// Guest Mode answers the List like `list_query_tasks`: the fixture and the
// expected titles are the pgTAP test's (supabase/tests/list_query_tasks_test.sql).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GuestSandbox, GuestTask } from "@/features/guest-mode";

import { resolveListProvider } from "@/features/list/api/resolve-list-provider";
import {
    DEFAULT_LIST_QUERY,
    type ListCondition,
    type ListQuery,
} from "@/features/list/lib/list-query";

const PROJECT = "p-list";
const MAIN = "b-main";
const SECOND = "b-second";
const SPRINT = "s-1";
const LABEL = "l-frontend";
const FIELD = "f-steps";
const OWNER = { id: "u-owner", name: "Olga Owner" };
const VIEWER = { id: "u-viewer", name: "Viktor Viewer" };
const TODAY = new Date(2026, 11, 10, 12, 0);

const ALL_OPEN = [
    "Alpha checkout",
    "Beta payments",
    "Delta second board",
    "Epsilon subtask",
    "Eta open review",
    "Gamma release notes",
];

async function startFixture() {
    const guestMode = await import("@/features/guest-mode");
    guestMode.startGuestSession();
    guestMode.updateGuestSandbox(writeFixture);
    return resolveListProvider(true);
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
        boardId: MAIN,
        createdAt: "2026-11-01T10:00:00.000Z",
        position: 0,
        priority: "medium",
        projectId: PROJECT,
        status: "todo",
        type: "task",
        ...fields,
    };
}

async function titlesFound(
    conditions: ListCondition[],
    text = ""
): Promise<string[]> {
    const provider = await startFixture();
    const page = await provider.fetchListPage({
        limit: 200,
        now: TODAY,
        offset: 0,
        projectId: PROJECT,
        query: {
            ...DEFAULT_LIST_QUERY,
            conditions,
            sort: { direction: "asc", field: "title" },
            text,
        },
    });
    return page.tasks.map((row) => row.title);
}

function writeFixture(sandbox: GuestSandbox) {
    sandbox.boards.push(
        {
            allowedHeadPatterns: [],
            columns: [
                { id: "todo", isDone: false, name: "To Do", position: 0 },
                {
                    id: "in_progress",
                    isDone: false,
                    name: "In Progress",
                    position: 1,
                },
                { id: "done", isDone: true, name: "Done", position: 2 },
            ],
            defaultTaskType: "task",
            id: MAIN,
            name: "Main",
            position: 0,
            projectId: PROJECT,
            repositoryBaseBranches: [],
        },
        {
            allowedHeadPatterns: [],
            columns: [
                { id: "todo", isDone: false, name: "To Do", position: 0 },
                {
                    id: "wip",
                    isDone: false,
                    name: " in progress ",
                    position: 1,
                },
                { id: "shipped", isDone: true, name: "Shipped", position: 2 },
            ],
            defaultTaskType: "task",
            id: SECOND,
            name: "Second",
            position: 1,
            projectId: PROJECT,
            repositoryBaseBranches: [],
        }
    );
    sandbox.sprints.push({
        boardId: SECOND,
        committedTaskIds: [],
        completedTaskIds: [],
        createdAt: "2026-11-01T10:00:00.000Z",
        id: SPRINT,
        name: "Sprint 1",
        projectId: PROJECT,
        state: "draft",
    });
    sandbox.labels.push({
        color: "blue",
        id: LABEL,
        name: "frontend",
        projectId: PROJECT,
    });
    sandbox.tasks.push(
        task({
            createdAt: "2026-10-01T10:00:00.000Z",
            id: "epic",
            key: "EPIC-1",
            title: "Epic checkout",
            type: "epic",
        }),
        task({
            assignee: VIEWER,
            createdAt: "2026-11-01T10:00:00.000Z",
            deadline: "2026-12-01",
            epicId: "epic",
            estimate: 3,
            id: "alpha",
            key: "TASK-2",
            labelIds: [LABEL],
            priority: "high",
            title: "Alpha checkout",
        }),
        task({
            createdAt: "2026-11-05T10:00:00.000Z",
            deadline: "2026-12-20",
            description:
                "<p>Платежи проходят через <strong>шлюз</strong> банка</p>",
            estimate: 8,
            id: "beta",
            key: "BUG-3",
            priority: "urgent",
            status: "in_progress",
            title: "Beta payments",
            type: "bug",
        }),
        task({
            createdAt: "2026-11-10T10:00:00.000Z",
            deadline: "2026-11-01",
            id: "gamma",
            key: "STORY-4",
            priority: "low",
            status: "done",
            title: "Gamma release notes",
            type: "story",
        }),
        task({
            boardId: SECOND,
            createdAt: "2026-11-15T10:00:00.000Z",
            gitLinks: [
                {
                    pr: { number: 11, state: "merged", url: "https://x/11" },
                    repositoryId: "r",
                },
            ],
            id: "delta",
            key: "TASK-5",
            sprintId: SPRINT,
            status: "wip",
            title: "Delta second board",
        }),
        task({
            archivedAt: "2026-11-23T10:00:00.000Z",
            createdAt: "2026-11-22T10:00:00.000Z",
            id: "zeta",
            key: "TASK-6",
            title: "Zeta archived",
        }),
        task({
            boardId: SECOND,
            createdAt: "2026-11-25T10:00:00.000Z",
            gitLinks: [
                {
                    pr: { number: 12, state: "open", url: "https://x/12" },
                    repositoryId: "r",
                },
            ],
            id: "eta",
            key: "TASK-7",
            title: "Eta open review",
        }),
        task({
            createdAt: "2026-11-20T10:00:00.000Z",
            id: "epsilon",
            key: "TASK-8",
            parentId: "alpha",
            title: "Epsilon subtask",
        })
    );
    sandbox.taskLinks.push({
        id: "link",
        kind: "blocks",
        sourceTaskId: "alpha",
        targetTaskId: "delta",
    });
    sandbox.customFieldValues.push({
        fieldId: FIELD,
        taskId: "eta",
        value: "Click the red button",
    });
    sandbox.activity.push({
        action: "task_updated",
        createdAt: "2026-12-05T09:00:00.000Z",
        id: "activity",
        metadata: { changes: [] },
        projectId: PROJECT,
        taskId: "alpha",
    });
}

beforeEach(() => {
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("Guest List, by the RPC's rules", () => {
    it.each<[string, ListCondition[], string[]]>([
        ["no conditions: no archived Task, no Epic", [], ALL_OPEN],
        [
            "include archive",
            [{ field: "archived", op: "include" }],
            [...ALL_OPEN, "Zeta archived"],
        ],
        [
            "Task type = Epic",
            [{ field: "type", op: "is", values: ["epic"] }],
            ["Epic checkout"],
        ],
        [
            "column In Progress on every Board",
            [{ field: "column", op: "is", values: ["In Progress"] }],
            ["Beta payments", "Delta second board"],
        ],
        [
            "Board and column together",
            [
                { field: "board", op: "is", values: [SECOND] },
                { field: "column", op: "is", values: ["in progress"] },
            ],
            ["Delta second board"],
        ],
        ["Done", [{ field: "done", op: "is" }], ["Gamma release notes"]],
        [
            "Priority high, urgent",
            [{ field: "priority", op: "is", values: ["high", "urgent"] }],
            ["Alpha checkout", "Beta payments"],
        ],
        [
            "Assignee is empty",
            [{ field: "assignee", op: "isEmpty" }],
            ALL_OPEN.filter((title) => title !== "Alpha checkout"),
        ],
        [
            "Label is frontend",
            [{ field: "label", op: "is", values: [LABEL] }],
            ["Alpha checkout"],
        ],
        [
            "Epic, through the Parent Task",
            [{ field: "epic", op: "is", values: ["epic"] }],
            ["Alpha checkout", "Epsilon subtask"],
        ],
        [
            "Sprint is Backlog",
            [{ field: "sprint", op: "is", values: ["backlog"] }],
            ALL_OPEN.filter((title) => title !== "Delta second board"),
        ],
        [
            "only root Tasks",
            [{ field: "parent", op: "isEmpty" }],
            ALL_OPEN.filter((title) => title !== "Epsilon subtask"),
        ],
        [
            "overdue, not Done",
            [{ field: "deadline", op: "overdue" }],
            ["Alpha checkout"],
        ],
        [
            "Deadline between",
            [
                {
                    field: "deadline",
                    from: "2026-12-15",
                    op: "between",
                    to: "2026-12-31",
                },
            ],
            ["Beta payments"],
        ],
        [
            "updated counts Activity",
            [{ field: "updated", from: "2026-12-01", op: "between" }],
            ["Alpha checkout"],
        ],
        [
            "Estimate between 5 and 13",
            [{ field: "estimate", from: "5", op: "between", to: "13" }],
            ["Beta payments"],
        ],
        [
            "blocked by an open Task",
            [{ field: "blocked", op: "is" }],
            ["Delta second board"],
        ],
        [
            "PR merged",
            [{ field: "prMerged", op: "is" }],
            ["Delta second board"],
        ],
        [
            "Custom field contains",
            [{ field: "custom", fieldId: FIELD, op: "contains", text: "RED" }],
            ["Eta open review"],
        ],
    ])("%s", async (_case, conditions, expected) => {
        expect(await titlesFound(conditions)).toEqual(expected);
    });

    it.each([
        ["another Russian word form", "шлюзы"],
        ["a Russian word form that is no substring", "платежами"],
    ])("text finds %s in the Description", async (_case, text) => {
        expect(await titlesFound([], text)).toEqual(["Beta payments"]);
    });

    it("text finds a Task by its key and nothing else", async () => {
        expect(await titlesFound([], "TASK-7")).toEqual(["Eta open review"]);
    });

    it("pages newest first and counts every match", async () => {
        const provider = await startFixture();
        const query: ListQuery = { ...DEFAULT_LIST_QUERY, conditions: [] };

        const page = await provider.fetchListPage({
            limit: 2,
            now: TODAY,
            offset: 2,
            projectId: PROJECT,
            query,
        });

        expect(page.tasks.map((row) => row.title)).toEqual([
            "Delta second board",
            "Gamma release notes",
        ]);
        expect(page.total).toBe(6);
    });
});
