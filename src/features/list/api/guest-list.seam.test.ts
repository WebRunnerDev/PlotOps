// Guest Mode answers the List like `list_query_tasks`: the fixture and the
// expected titles are the pgTAP test's (supabase/tests/list_query_tasks_test.sql).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GuestSandbox, GuestTask } from "@/features/guest-mode";

import { resolveListProvider } from "@/features/list/api/resolve-list-provider";
import {
    DEFAULT_LIST_QUERY,
    type ListCondition,
    type ListQuery,
    type ListWhere,
} from "@/features/list/lib/list-query";
import { commentPlainText } from "@/features/list/lib/run-list-query";

const PROJECT = "p-list";
const MAIN = "b-main";
const SECOND = "b-second";
const SPRINT = "s-1";
const LABEL = "l-frontend";
const FIELD = "f-test-plan";
const OWNER = { id: "u-owner", name: "Olga Owner" };
const AUTHOR = { id: "u-author", name: "Anna Author" };
const VIEWER = { id: "u-viewer", name: "Viktor Viewer" };
const TODAY = "2026-12-10";
/** The Task "TASK-7" finds through its Comment, as the pgTAP alias. */
const FOUND_BY_COMMENT = "alpha";

const ALL_OPEN = [
    "Alpha checkout",
    "Beta payments",
    "Delta second board",
    "Epsilon subtask",
    "Eta open review",
    "Gamma release notes",
];

/** A page of a text search sorted by title A→Z, as a next page asks for it. */
async function pageFound(
    text: string,
    comments: boolean,
    page: { commentTaskIds?: string[]; limit: number; offset: number }
) {
    const provider = await startFixture();
    return provider.fetchListPage({
        ...page,
        projectId: PROJECT,
        query: {
            ...DEFAULT_LIST_QUERY,
            comments,
            sort: { direction: "asc", field: "title" },
            text,
        },
        today: TODAY,
    });
}

async function rowsFound(
    conditions: ListCondition[],
    text: string,
    comments: boolean
) {
    const provider = await startFixture();
    const page = await provider.fetchListPage({
        limit: 200,
        offset: 0,
        projectId: PROJECT,
        query: {
            ...DEFAULT_LIST_QUERY,
            comments,
            conditions,
            sort: { direction: "asc", field: "title" },
            text,
        },
        today: TODAY,
    });
    return page.tasks;
}

/** "Title: snippet" of each Task a text search finds; "Title: -" without one. */
async function snippetsFound(
    text: string,
    comments: boolean
): Promise<string[]> {
    const rows = await rowsFound([], text, comments);
    return rows.map(
        (row) => `${row.title}: ${row.commentMatch?.snippet ?? "-"}`
    );
}

async function startFixture() {
    const guestMode = await import("@/features/guest-mode");
    await guestMode.startGuestSession();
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
    text = "",
    comments = false
): Promise<string[]> {
    const rows = await rowsFound(conditions, text, comments);
    return rows.map((row) => row.title);
}

/** Titles found for conditions in a grouping (and a text), A→Z. */
async function titlesWhere(
    conditions: ListCondition[],
    where: ListWhere,
    text = "",
    comments = false
): Promise<string[]> {
    const provider = await startFixture();
    const page = await provider.fetchListPage({
        limit: 200,
        offset: 0,
        projectId: PROJECT,
        query: {
            ...DEFAULT_LIST_QUERY,
            comments,
            conditions,
            sort: { direction: "asc", field: "title" },
            text,
            where,
        },
        today: TODAY,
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
            author: AUTHOR,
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
            description: "<p>Follows TASK-7</p>",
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
    sandbox.customFieldDefinitions.push({
        appliesTo: ["task"],
        id: FIELD,
        name: "Test plan",
        position: 5,
        projectId: PROJECT,
    });
    sandbox.customFieldValues.push(
        {
            fieldId: FIELD,
            taskId: "eta",
            value: "Click the red button",
        },
        // Gamma is a Story: the field does not apply, its value stays hidden.
        {
            fieldId: FIELD,
            taskId: "gamma",
            value: "Red herring",
        }
    );
    // Gamma: a root Comment with entities. Delta: an older root and a newer
    // reply, both naming the invoice. Alpha: a Comment naming Eta's key.
    // Beta: a long Comment, cut around its hit, whose author was deleted.
    const comment = (
        id: string,
        taskId: string,
        body: string,
        createdAt: string,
        parentId?: string
    ) => ({
        author: taskId === "beta" ? undefined : OWNER,
        body,
        createdAt,
        id,
        parentId,
        projectId: PROJECT,
        taskId,
        updatedAt: createdAt,
    });
    sandbox.comments.push(
        comment(
            "c-gamma",
            "gamma",
            "<p>Релиз ждёт &amp; подписи <strong>юриста</strong></p>",
            "2026-11-11T10:00:00.000Z"
        ),
        comment(
            "c-delta-root",
            "delta",
            "<p>First invoice draft</p>",
            "2026-11-16T10:00:00.000Z"
        ),
        comment(
            "c-delta-reply",
            "delta",
            "<p>The invoice is paid</p>",
            "2026-11-17T10:00:00.000Z",
            "c-delta-root"
        ),
        comment(
            "c-beta",
            "beta",
            `<p>${"lorem ".repeat(20)}ledger ${"ipsum ".repeat(40)}</p>`,
            "2026-11-06T10:00:00.000Z"
        ),
        comment(
            "c-alpha",
            "alpha",
            "<p>Blocked on TASK-7</p>",
            "2026-11-02T10:00:00.000Z"
        )
    );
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
            "Author is a person",
            [{ field: "author", op: "is", values: [AUTHOR.id] }],
            ["Gamma release notes"],
        ],
        [
            "Author is not the Owner",
            [{ field: "author", op: "isNot", values: [OWNER.id] }],
            ["Gamma release notes"],
        ],
        [
            "Assignee is empty",
            [{ field: "assignee", op: "isEmpty" }],
            ALL_OPEN.filter((title) => title !== "Alpha checkout"),
        ],
        [
            "Assignee is no one",
            [{ field: "assignee", op: "is", values: ["none"] }],
            ALL_OPEN.filter((title) => title !== "Alpha checkout"),
        ],
        [
            "Assignee is a person or no one",
            [{ field: "assignee", op: "is", values: [VIEWER.id, "none"] }],
            ALL_OPEN,
        ],
        [
            "Assignee is not no one",
            [{ field: "assignee", op: "isNot", values: ["none"] }],
            ["Alpha checkout"],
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
            "Custom field contains, only on Tasks of the types it applies to",
            [{ field: "custom", fieldId: FIELD, op: "contains", text: "RED" }],
            ["Eta open review"],
        ],
        [
            "Custom field contains keeps a tab around the text, as btrim does",
            [
                {
                    field: "custom",
                    fieldId: FIELD,
                    op: "contains",
                    text: "\tred",
                },
            ],
            [],
        ],
        [
            "Custom field is empty, only on Tasks of the types it applies to",
            [{ field: "custom", fieldId: FIELD, op: "isEmpty" }],
            ["Alpha checkout", "Delta second board", "Epsilon subtask"],
        ],
        [
            "Custom field is not empty, only on Tasks of the types it applies to",
            [{ field: "custom", fieldId: FIELD, op: "isNotEmpty" }],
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

    it("text shaped like a key finds that Task and Tasks whose title or Description contain it, nothing fuzzy", async () => {
        expect(await titlesFound([], "TASK-7")).toEqual([
            "Epsilon subtask",
            "Eta open review",
        ]);
    });

    it("text alone does not look in Comments", async () => {
        expect(await titlesFound([], "юриста")).toEqual([]);
    });

    it("text in Comments shows the matching Comment as plain text", async () => {
        expect(await snippetsFound("юриста", true)).toEqual([
            "Gamma release notes: Релиз ждёт & подписи юриста",
        ]);
    });

    it.each([
        ["&amp;", "&", "<p>Tom &amp; Jerry</p>", "Tom & Jerry"],
        ["&lt;", "<", "<p>a &lt; b</p>", "a < b"],
        ["&gt;", ">", "<p>a &gt; b</p>", "a > b"],
        ["&quot;", "a double quote", "<p>say &quot;hi&quot;</p>", 'say "hi"'],
        ["&#39;", "an apostrophe", "<p>it&#39;s</p>", "it's"],
        ["&nbsp;", "a space", "<p>a&nbsp;b</p>", "a b"],
    ])("a Comment's %s reads as %s", (_entity, _meaning, body, expected) => {
        expect(commentPlainText(body)).toBe(expected);
    });

    it("text in Comments finds another Russian word form", async () => {
        expect(await titlesFound([], "юристу", true)).toEqual([
            "Gamma release notes",
        ]);
    });

    it("text in Comments searches replies and shows the newest matching Comment", async () => {
        expect(await snippetsFound("invoice", true)).toEqual([
            "Delta second board: The invoice is paid",
        ]);
    });

    it("a row found by a Comment names that Comment: its id, its author and when it was written", async () => {
        const rows = await rowsFound([], "invoice", true);
        expect(rows.map((row) => row.commentMatch)).toEqual([
            {
                authorName: "Olga Owner",
                createdAt: "2026-11-17T10:00:00.000Z",
                id: "c-delta-reply",
                snippet: "The invoice is paid",
            },
        ]);
    });

    it("a row found by the Comment of a deleted author names the Comment and no author", async () => {
        const rows = await rowsFound([], "ledger", true);
        expect(
            rows.map((row) => [
                row.commentMatch?.id,
                row.commentMatch?.authorName,
            ])
        ).toEqual([["c-beta", undefined]]);
    });

    it("a long Comment shows a window around the hit, cut at words, with … where text was cut", async () => {
        expect(await snippetsFound("ledger", true)).toEqual([
            "Beta payments: …lorem lorem lorem lorem lorem lorem ledger ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum…",
        ]);
    });

    it("text shaped like a key, in Comments too, adds the Task whose Comment contains it", async () => {
        expect(await titlesFound([], "TASK-7", true)).toEqual([
            "Alpha checkout",
            "Epsilon subtask",
            "Eta open review",
        ]);
    });

    it("a Task found by its title alone has no snippet", async () => {
        expect(await snippetsFound("gamma", true)).toEqual([
            "Gamma release notes: -",
        ]);
    });

    it("text in Comments and conditions are joined by AND", async () => {
        expect(
            await titlesFound([{ field: "done", op: "isNot" }], "юриста", true)
        ).toEqual([]);
    });

    it("searching Comments with no text filters nothing", async () => {
        expect(await titlesFound([], "", true)).toEqual(ALL_OPEN);
    });

    it("a search in Comments hands back, on the page's first row only, the Tasks it found through a Comment", async () => {
        const page = await pageFound("TASK-7", true, { limit: 200, offset: 0 });
        expect(page.tasks.map((row) => row.title)).toEqual([
            "Alpha checkout",
            "Epsilon subtask",
            "Eta open review",
        ]);
        expect(page.commentTaskIds).toEqual([FOUND_BY_COMMENT]);
    });

    it("a next page given the Tasks found through a Comment returns those Tasks with their Comment and the full total", async () => {
        const page = await pageFound("TASK-7", true, {
            commentTaskIds: [FOUND_BY_COMMENT],
            limit: 1,
            offset: 0,
        });
        expect(
            page.tasks.map((row) => [row.title, row.commentMatch?.id])
        ).toEqual([["Alpha checkout", "c-alpha"]]);
        expect(page.total).toBe(3);
        expect(page.commentTaskIds).toBeUndefined();
    });

    it("a next page given no Task found through a Comment reads no Comment to find one", async () => {
        const page = await pageFound("юриста", true, {
            commentTaskIds: [],
            limit: 200,
            offset: 0,
        });
        expect(page.tasks).toEqual([]);
    });

    it("Tasks found through a Comment are ignored when Comments are not searched", async () => {
        const page = await pageFound("юриста", false, {
            commentTaskIds: ["gamma"],
            limit: 200,
            offset: 0,
        });
        expect(page.tasks).toEqual([]);
    });

    it("gives a Task whose column is gone no column name, as the RPC's join does", async () => {
        const guestMode = await import("@/features/guest-mode");
        const provider = await startFixture();
        guestMode.updateGuestSandbox((sandbox) => {
            const eta = sandbox.tasks.find((item) => item.id === "eta");
            if (eta) eta.status = "gone";
        });

        const page = await provider.fetchListPage({
            limit: 200,
            offset: 0,
            projectId: PROJECT,
            query: {
                ...DEFAULT_LIST_QUERY,
                conditions: [{ field: "column", op: "is", values: ["gone"] }],
            },
            today: TODAY,
        });

        expect(page.tasks).toEqual([]);
    });

    it("pages newest first and counts every match", async () => {
        const provider = await startFixture();
        const query: ListQuery = { ...DEFAULT_LIST_QUERY, conditions: [] };

        const page = await provider.fetchListPage({
            limit: 2,
            offset: 2,
            projectId: PROJECT,
            query,
            today: TODAY,
        });

        expect(page.tasks.map((row) => row.title)).toEqual([
            "Delta second board",
            "Gamma release notes",
        ]);
        expect(page.total).toBe(6);
    });
});

describe("Guest List, conditions joined by OR and brackets", () => {
    it("finds the Tasks that meet either condition of an OR", async () => {
        expect(
            await titlesWhere(
                [
                    { field: "priority", op: "is", values: ["urgent"] },
                    { field: "assignee", op: "is", values: [VIEWER.id] },
                ],
                { items: [0, 1], join: "or" }
            )
        ).toEqual(["Alpha checkout", "Beta payments"]);
    });

    it("joins a bracketed OR with the rest by AND", async () => {
        expect(
            await titlesWhere(
                [
                    { field: "type", op: "is", values: ["bug"] },
                    { field: "type", op: "is", values: ["story"] },
                    { field: "done", op: "isNot" },
                ],
                {
                    items: [{ items: [0, 1], join: "or" }, 2],
                    join: "and",
                }
            )
        ).toEqual(["Beta payments"]);
    });

    it("finds by the text inside an OR", async () => {
        expect(
            await titlesWhere(
                [{ field: "label", op: "is", values: [LABEL] }],
                { items: ["text", 0], join: "or" },
                "шлюз"
            )
        ).toEqual(["Alpha checkout", "Beta payments"]);
    });

    it("finds by a Comment inside an OR when Comments are searched", async () => {
        expect(
            await titlesWhere(
                [{ field: "priority", op: "is", values: ["urgent"] }],
                { items: ["text", 0], join: "or" },
                "юриста",
                true
            )
        ).toEqual(["Beta payments", "Gamma release notes"]);
    });

    it("refuses a grouping that names a condition twice", async () => {
        await expect(
            titlesWhere(
                [
                    { field: "done", op: "isNot" },
                    { field: "blocked", op: "is" },
                ],
                { items: [0, 0, 1], join: "or" }
            )
        ).rejects.toMatchObject({
            code: "22023",
            message: "List where must name each condition once",
        });
    });

    it("joins a text the grouping leaves out with it by AND", async () => {
        expect(
            await titlesWhere(
                [
                    { field: "priority", op: "is", values: ["urgent"] },
                    { field: "assignee", op: "is", values: [VIEWER.id] },
                ],
                { items: [0, 1], join: "or" },
                "Alpha"
            )
        ).toEqual(["Alpha checkout"]);
    });
});
