import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
    DatabaseBoardTask,
    DatabaseTaskBlockerLink,
    DatabaseTeamTask,
} from "./board-mappers";

/** One PostgREST request the code under test built: table + chained calls. */
type Request = {
    calls: Array<{ args: unknown[]; method: string }>;
    table: string;
};

type Response = { data: unknown; error: null | { message: string } };

const requests: Request[] = [];
let respond: (request: Request) => Response = () => ({
    data: [],
    error: null,
});

/** A chainable, awaitable stand-in for the supabase-js query builder. */
function queryBuilder(table: string) {
    const request: Request = { calls: [], table };
    requests.push(request);
    const builder: object = new Proxy(
        {},
        {
            get(_target, property) {
                if (property === "then") {
                    return (
                        resolve: (value: Response) => unknown,
                        reject: (reason: unknown) => unknown
                    ) =>
                        Promise.resolve(respond(request)).then(resolve, reject);
                }
                return (...callArguments: unknown[]) => {
                    request.calls.push({
                        args: callArguments,
                        method: String(property),
                    });
                    return builder;
                };
            },
        }
    );
    return builder;
}

vi.mock("@/shared/api/supabase", () => ({
    supabase: { from: (table: string) => queryBuilder(table) },
}));

const {
    fetchArchivedTasks,
    fetchBoardTasks,
    fetchChangedTasks,
    fetchProjectTasks,
    fetchTaskByKey,
    fetchTaskDetails,
    fetchTeamTasks,
} = await import("./tasks-api");

function archivedRow(
    index: number,
    id: string,
    archivedAt: string
): DatabaseBoardTask {
    return { ...boardRow(index), archived_at: archivedAt, id };
}

function argumentsOf(request: Request, method: string): undefined | unknown[] {
    return request.calls.find((call) => call.method === method)?.args;
}

function boardRow(index: number): DatabaseBoardTask {
    return {
        archived_at: null,
        archived_by: null,
        archived_by_profile: null,
        assignee: null,
        assignee_id: null,
        author: null,
        author_id: null,
        board_id: "board-1",
        created_at: "2026-11-01T00:00:00.000Z",
        deadline: null,
        estimate: null,
        id: `task-${index}`,
        linked_commit_sha: null,
        parent_id: null,
        position: index,
        priority: null,
        project_id: "project-1",
        sprint_id: null,
        sprint_position: null,
        status: "todo",
        task_key: `TASK-${index + 1}`,
        task_labels: null,
        task_type: "task",
        title: `Task ${index + 1}`,
    };
}

/** Code-unit order, like Postgres orders uuid (lowercase hex) values. */
function compareCodeUnits(left: unknown, right: unknown): number {
    const [a, b] = [String(left), String(right)];
    if (a === b) return 0;
    return a < b ? -1 : 1;
}

/** The server's row cap (`max_rows`) the fake PostgREST applies. */
let maxRows = 1000;

/** Rows a list query read, as the ids the list returned. */
function idsOf(items: ReadonlyArray<{ id: string }>): string[] {
    return items.map((item) => item.id);
}

function selectOf(request: Request): string {
    return String(argumentsOf(request, "select")?.[0] ?? "");
}

/**
 * Answer one request like PostgREST would: honour its `order`, `gt`,
 * `range` and `limit`, then cut at `max_rows`. Filters (`eq`, `is`, …) are
 * the caller's job: `rows` are the rows that match them.
 */
function serve<T extends object>(
    request: Request,
    rows: readonly T[]
): Response {
    let result = [...rows];
    for (const call of request.calls) {
        if (call.method !== "gt") continue;
        const [column, value] = call.args as [keyof T, unknown];
        result = result.filter(
            (row) => compareCodeUnits(row[column], value) > 0
        );
    }
    const orders = request.calls
        .filter((call) => call.method === "order")
        .map(
            (call) =>
                call.args as [keyof T, undefined | { ascending?: boolean }]
        );
    result.sort((left, right) => {
        for (const [column, options] of orders) {
            const [a, b] = [left[column], right[column]];
            const order =
                typeof a === "number" && typeof b === "number"
                    ? a - b
                    : compareCodeUnits(a, b);
            if (order !== 0)
                return options?.ascending === false ? -order : order;
        }
        return 0;
    });
    const range = argumentsOf(request, "range") as [number, number] | undefined;
    if (range) result = result.slice(range[0], range[1] + 1);
    const limit = argumentsOf(request, "limit") as [number] | undefined;
    if (limit) result = result.slice(0, limit[0]);
    return { data: result.slice(0, maxRows), error: null };
}

beforeEach(() => {
    requests.length = 0;
    maxRows = 1000;
    respond = () => ({ data: [], error: null });
});

describe("fetchBoardTasks", () => {
    it("pages past PostgREST's 1000-row cap, so no Task is cut (#426)", async () => {
        const rows = Array.from({ length: 2345 }, (_, index) =>
            boardRow(index)
        );
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, rows)
                : serve(request, []);

        const { taskPositions, tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toHaveLength(2345);
        expect(tasks.at(-1)?.key).toBe("TASK-2345");
        expect(taskPositions.get("task-2344")).toBe(2344);
    });

    it("reads every Task when the server's max_rows is below the page size", async () => {
        maxRows = 500;
        const rows = Array.from({ length: 2345 }, (_, index) =>
            boardRow(index)
        );
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, rows)
                : serve(request, []);

        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toHaveLength(2345);
        expect(new Set(idsOf(tasks)).size).toBe(2345);
    });

    it("skips no other Task when a Task read on page one is archived mid-read", async () => {
        let rows = Array.from({ length: 2345 }, (_, index) => boardRow(index));
        let taskRequests = 0;
        respond = (request) => {
            if (request.table !== "tasks") return serve(request, []);
            const response = serve(request, rows);
            taskRequests += 1;
            // After page one, its first Task leaves the active Board list.
            if (taskRequests === 1) {
                const [first] = response.data as DatabaseBoardTask[];
                rows = rows.filter((row) => row.id !== first?.id);
            }
            return response;
        };

        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toHaveLength(2345);
        expect(new Set(idsOf(tasks)).size).toBe(2345);
    });

    it("lists a Task once when it moved to the end of the Board mid-read", async () => {
        let rows = Array.from({ length: 1500 }, (_, index) => boardRow(index));
        let taskRequests = 0;
        respond = (request) => {
            if (request.table !== "tasks") return serve(request, []);
            const response = serve(request, rows);
            taskRequests += 1;
            if (taskRequests === 1) {
                const [first] = response.data as DatabaseBoardTask[];
                rows = rows.map((row) =>
                    row.id === first?.id ? { ...row, position: 9999 } : row
                );
            }
            return response;
        };

        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toHaveLength(1500);
        expect(new Set(idsOf(tasks)).size).toBe(1500);
    });

    it("keeps Manual order: position, then oldest first, then id", async () => {
        const rows: DatabaseBoardTask[] = [
            { ...boardRow(0), id: "a", position: 3 },
            {
                ...boardRow(1),
                created_at: "2026-11-02T00:00:00.000Z",
                id: "b",
                position: 1,
            },
            {
                ...boardRow(2),
                created_at: "2026-11-01T00:00:00.000Z",
                id: "c",
                position: 1,
            },
            {
                ...boardRow(3),
                created_at: "2026-11-01T00:00:00.000Z",
                id: "d",
                position: 1,
            },
            { ...boardRow(4), id: "e", position: 2 },
        ];
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, rows)
                : serve(request, []);

        const { tasks } = await fetchBoardTasks("board-1");

        expect(idsOf(tasks)).toEqual(["c", "d", "b", "e", "a"]);
    });

    it("selects no Description and no Task Link embeds", async () => {
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, [boardRow(0)])
                : serve(request, []);

        const { tasks } = await fetchBoardTasks("board-1");

        const listRequest = requests.find(
            (request) => request.table === "tasks"
        );
        expect(listRequest && selectOf(listRequest)).not.toMatch(/description/);
        expect(listRequest && selectOf(listRequest)).not.toMatch(/task_links/);
        expect(tasks[0]).not.toHaveProperty("description");
        expect(tasks[0]).not.toHaveProperty("relatedTasks");
    });

    it("marks Tasks with a not archived blocker from the Project's blocks links", async () => {
        const blockerLinks: DatabaseTaskBlockerLink[] = [
            {
                id: "link-1",
                source: { archived_at: null },
                source_task_id: "elsewhere-1",
                target_task_id: "task-0",
            },
            {
                id: "link-2",
                source: { archived_at: "2026-11-02T00:00:00.000Z" },
                source_task_id: "archived-1",
                target_task_id: "task-1",
            },
        ];
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, [boardRow(0), boardRow(1)])
                : serve(request, blockerLinks);

        const { tasks } = await fetchBoardTasks("board-1");

        const linksRequest = requests.find(
            (request) => request.table === "task_links"
        );
        expect(linksRequest && argumentsOf(linksRequest, "eq")).toBeDefined();
        expect(
            linksRequest?.calls.filter((call) => call.method === "eq")
        ).toEqual(
            expect.arrayContaining([
                { args: ["project_id", "project-1"], method: "eq" },
                { args: ["kind", "blocks"], method: "eq" },
            ])
        );
        const byId = new Map(tasks.map((task) => [task.id, task]));
        expect(byId.get("task-0")?.blockerIds).toEqual(["elsewhere-1"]);
        expect(byId.get("task-0")?.hasOpenBlocker).toBe(true);
        expect(byId.get("task-1")?.blockerIds).toBeUndefined();
        expect(byId.get("task-1")?.hasOpenBlocker).toBe(false);
    });

    it("reads every blocks link when the server's max_rows is below the page size", async () => {
        maxRows = 500;
        const blockerLinks: DatabaseTaskBlockerLink[] = Array.from(
            { length: 1234 },
            (_, index) => ({
                id: `link-${index}`,
                source: { archived_at: null },
                source_task_id: `blocker-${index}`,
                target_task_id: "task-0",
            })
        );
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, [boardRow(0)])
                : serve(request, blockerLinks);

        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks[0]?.blockerIds).toHaveLength(1234);
    });

    it("skips the blockers lookup for an empty Board", async () => {
        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toEqual([]);
        expect(requests.some((request) => request.table === "task_links")).toBe(
            false
        );
    });
});

describe("fetchChangedTasks", () => {
    it("reads Tasks changed by Realtime events in one request, with their blocks links (#427)", async () => {
        const rows = [
            {
                ...boardRow(0),
                blocked_by: [
                    {
                        kind: "blocks",
                        source: { archived_at: null },
                        source_task_id: "open-blocker",
                    },
                    {
                        kind: "blocks",
                        source: { archived_at: "2026-11-02T00:00:00Z" },
                        source_task_id: "archived-blocker",
                    },
                    {
                        kind: "relates_to",
                        source: { archived_at: null },
                        source_task_id: "related",
                    },
                ],
                blocks: [
                    { kind: "blocks", target_task_id: "blocked" },
                    { kind: "relates_to", target_task_id: "related" },
                ],
                parent_id: "parent-1",
                position: 7,
            },
        ];
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, rows)
                : serve(request, []);

        const [changed] = await fetchChangedTasks(
            ["task-0"],
            new Map([["parent-1", { epic_id: "epic-1", task_key: "TASK-90" }]])
        );

        expect(requests).toHaveLength(1);
        expect(argumentsOf(requests[0]!, "in")).toEqual(["id", ["task-0"]]);
        expect(changed?.position).toBe(7);
        expect(changed?.blocksTaskIds).toEqual(["blocked"]);
        expect(changed?.task.blockerIds).toEqual(["open-blocker"]);
        expect(changed?.task.hasOpenBlocker).toBe(true);
        expect(changed?.task.parentKey).toBe("TASK-90");
        expect(changed?.task.parentEpicId).toBe("epic-1");
    });

    it("looks up only Parents it was not told about", async () => {
        const rows = [
            {
                ...boardRow(0),
                blocked_by: [],
                blocks: [],
                parent_id: "parent-2",
            },
        ];
        respond = (request) =>
            (argumentsOf(request, "in")?.[1] as string[]).includes("task-0")
                ? serve(request, rows)
                : {
                      data: [
                          {
                              epic_id: null,
                              id: "parent-2",
                              task_key: "TASK-50",
                          },
                      ],
                      error: null,
                  };

        const [changed] = await fetchChangedTasks(["task-0"], new Map());

        expect(requests).toHaveLength(2);
        expect(argumentsOf(requests[1]!, "in")).toEqual(["id", ["parent-2"]]);
        expect(changed?.task.parentKey).toBe("TASK-50");
    });

    it("splits many ids over requests of at most 100", async () => {
        const rows = Array.from({ length: 150 }, (_, index) => ({
            ...boardRow(index),
            blocked_by: [],
            blocks: [],
        }));
        respond = (request) => {
            const ids = new Set(argumentsOf(request, "in")?.[1] as string[]);
            return { data: rows.filter((row) => ids.has(row.id)), error: null };
        };

        const changed = await fetchChangedTasks(
            rows.map((row) => row.id),
            new Map()
        );

        expect(requests).toHaveLength(2);
        expect(changed).toHaveLength(150);
    });

    it("asks for nothing when no Task changed", async () => {
        expect(await fetchChangedTasks([], new Map())).toEqual([]);
        expect(requests).toHaveLength(0);
    });
});

describe("fetchProjectTasks", () => {
    it("pages the Project list too, archived Tasks included on request", async () => {
        const rows = Array.from({ length: 1001 }, (_, index) =>
            boardRow(index)
        );
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, rows)
                : serve(request, []);

        const tasks = await fetchProjectTasks("project-1", {
            includeArchived: true,
        });

        expect(tasks).toHaveLength(1001);
        const listRequests = requests.filter(
            (request) => request.table === "tasks"
        );
        expect(
            listRequests.some((request) =>
                request.calls.some(
                    (call) =>
                        call.method === "is" && call.args[0] === "archived_at"
                )
            )
        ).toBe(false);
    });

    it("lists the newest Task first, then by id", async () => {
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, [
                      { ...boardRow(0), id: "a" },
                      {
                          ...boardRow(1),
                          created_at: "2026-11-03T00:00:00.000Z",
                          id: "b",
                      },
                      {
                          ...boardRow(2),
                          created_at: "2026-11-02T00:00:00.000Z",
                          id: "d",
                      },
                      {
                          ...boardRow(3),
                          created_at: "2026-11-02T00:00:00.000Z",
                          id: "c",
                      },
                  ])
                : serve(request, []);

        const tasks = await fetchProjectTasks("project-1");

        expect(idsOf(tasks)).toEqual(["b", "c", "d", "a"]);
    });
});

describe("fetchArchivedTasks", () => {
    it("lists the latest archived Task first, then by id", async () => {
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, [
                      archivedRow(0, "a", "2026-11-01T00:00:00.000Z"),
                      archivedRow(1, "b", "2026-11-03T00:00:00.000Z"),
                      archivedRow(2, "d", "2026-11-02T00:00:00.000Z"),
                      archivedRow(3, "c", "2026-11-02T00:00:00.000Z"),
                  ])
                : serve(request, []);

        const tasks = await fetchArchivedTasks("board-1");

        expect(idsOf(tasks)).toEqual(["b", "c", "d", "a"]);
    });
});

describe("fetchTaskDetails", () => {
    it("loads the Description and Task Link peers of one Task by id", async () => {
        respond = () => ({
            data: {
                description: "<p>Body</p>",
                id: "task-7",
                incoming_links: [],
                outgoing_links: [
                    {
                        id: "link-1",
                        kind: "blocks",
                        target: {
                            archived_at: null,
                            board_id: "board-2",
                            id: "task-8",
                            status: "todo",
                            task_key: "TASK-8",
                            title: "Blocked",
                        },
                    },
                ],
            },
            error: null,
        });

        const details = await fetchTaskDetails("task-7");

        expect(requests).toHaveLength(1);
        const [request] = requests;
        expect(request?.table).toBe("tasks");
        expect(request && argumentsOf(request, "eq")).toEqual(["id", "task-7"]);
        expect(request && selectOf(request)).toMatch(/description/);
        expect(details).toEqual({
            description: "<p>Body</p>",
            id: "task-7",
            relatedTasks: [
                {
                    direction: "outgoing",
                    id: "link-1",
                    kind: "blocks",
                    otherBoardId: "board-2",
                    otherId: "task-8",
                    otherKey: "TASK-8",
                    otherStatus: "todo",
                    otherTitle: "Blocked",
                },
            ],
        });
    });

    it("answers null for a Task that is gone", async () => {
        respond = () => ({ data: null, error: null });

        expect(await fetchTaskDetails("task-gone")).toBeNull();
    });
});

describe("fetchTaskByKey", () => {
    it("finds a Task by its key in one query, archived ones included", async () => {
        respond = () => ({
            data: {
                archived_at: "2026-11-03T00:00:00.000Z",
                board_id: "board-3",
                id: "task-1500",
                task_key: "BUG-1500",
            },
            error: null,
        });

        const match = await fetchTaskByKey("project-1", " bug-1500 ");

        expect(requests).toHaveLength(1);
        const [request] = requests;
        expect(request?.table).toBe("tasks");
        expect(request?.calls.filter((call) => call.method === "eq")).toEqual([
            { args: ["project_id", "project-1"], method: "eq" },
            { args: ["task_key", "BUG-1500"], method: "eq" },
        ]);
        expect(request?.calls.some((call) => call.method === "is")).toBe(false);
        expect(match).toEqual({
            archivedAt: "2026-11-03T00:00:00.000Z",
            boardId: "board-3",
            id: "task-1500",
            key: "BUG-1500",
        });
    });

    it("answers null when no Task has the key", async () => {
        respond = () => ({ data: null, error: null });

        expect(await fetchTaskByKey("project-1", "TASK-404")).toBeNull();
    });

    it("throws the query error, so the deep link can offer a retry", async () => {
        respond = () => ({ data: null, error: { message: "network down" } });

        await expect(fetchTaskByKey("project-1", "TASK-1")).rejects.toEqual({
            message: "network down",
        });
    });
});

function teamRow(index: number): DatabaseTeamTask {
    return {
        assignee: null,
        board: { name: "Core" },
        board_id: "board-1",
        created_at: "2026-11-01T00:00:00.000Z",
        deadline: null,
        id: `task-${index}`,
        priority: null,
        project: { name: "Apollo" },
        project_id: "project-1",
        status: "todo",
        task_key: `TASK-${index + 1}`,
        task_type: "task",
        title: `Task ${index + 1}`,
    };
}

describe("fetchTeamTasks", () => {
    it("lists every Task once when a new Task is created mid-read", async () => {
        let rows = Array.from({ length: 1500 }, (_, index) => teamRow(index));
        let taskRequests = 0;
        respond = (request) => {
            if (request.table !== "tasks") return serve(request, []);
            const response = serve(request, rows);
            taskRequests += 1;
            // Newest first: under offset pages a new Task shifted the last
            // Task of page one onto page two.
            if (taskRequests === 1) {
                rows = [
                    {
                        ...teamRow(1500),
                        created_at: "2026-12-01T00:00:00.000Z",
                    },
                    ...rows,
                ];
            }
            return response;
        };

        const tasks = await fetchTeamTasks("team-1");

        const ids = new Set(idsOf(tasks));
        expect(ids.size).toBe(tasks.length);
        for (let index = 0; index < 1500; index += 1) {
            expect(ids.has(`task-${index}`)).toBe(true);
        }
    });

    it("lists the newest Task first, then by id", async () => {
        respond = (request) =>
            request.table === "tasks"
                ? serve(request, [
                      { ...teamRow(0), id: "a" },
                      {
                          ...teamRow(1),
                          created_at: "2026-11-03T00:00:00.000Z",
                          id: "b",
                      },
                      {
                          ...teamRow(2),
                          created_at: "2026-11-02T00:00:00.000Z",
                          id: "d",
                      },
                      {
                          ...teamRow(3),
                          created_at: "2026-11-02T00:00:00.000Z",
                          id: "c",
                      },
                  ])
                : serve(request, []);

        const tasks = await fetchTeamTasks("team-1");

        expect(idsOf(tasks)).toEqual(["b", "c", "d", "a"]);
    });
});
