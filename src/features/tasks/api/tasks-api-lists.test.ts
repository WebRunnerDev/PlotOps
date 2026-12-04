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
    fetchBoardTasks,
    fetchProjectTasks,
    fetchTaskByKey,
    fetchTaskDetails,
    fetchTeamTasks,
} = await import("./tasks-api");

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

/** Serve `rows` page by page, honouring each request's `range(from, to)`. */
function paged<T>(request: Request, rows: readonly T[]): Response {
    const range = argumentsOf(request, "range") as [number, number] | undefined;
    if (!range) return { data: rows.slice(0, 1000), error: null };
    const [from, to] = range;
    return {
        data: rows.slice(from, Math.min(to + 1, from + 1000)),
        error: null,
    };
}

function selectOf(request: Request): string {
    return String(argumentsOf(request, "select")?.[0] ?? "");
}

beforeEach(() => {
    requests.length = 0;
    respond = () => ({ data: [], error: null });
});

describe("fetchBoardTasks", () => {
    it("pages past PostgREST's 1000-row cap, so no Task is cut (#426)", async () => {
        const rows = Array.from({ length: 2345 }, (_, index) =>
            boardRow(index)
        );
        respond = (request) =>
            request.table === "tasks"
                ? paged(request, rows)
                : paged(request, []);

        const { taskPositions, tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toHaveLength(2345);
        expect(tasks.at(-1)?.key).toBe("TASK-2345");
        expect(taskPositions.get("task-2344")).toBe(2344);
        const taskPages = requests
            .filter((request) => request.table === "tasks")
            .map((request) => argumentsOf(request, "range"));
        expect(taskPages).toEqual([
            [0, 999],
            [1000, 1999],
            [2000, 2999],
        ]);
    });

    it("lists a Task once when it moved into the next page mid-read", async () => {
        const rows = Array.from({ length: 1000 }, (_, index) =>
            boardRow(index)
        );
        respond = (request) => {
            if (request.table !== "tasks") return paged(request, []);
            const range = argumentsOf(request, "range") as [number, number];
            // The last Task of page one shows up again on page two.
            return range[0] === 0
                ? paged(request, rows)
                : { data: [boardRow(999)], error: null };
        };

        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toHaveLength(1000);
        expect(new Set(tasks.map((task) => task.id)).size).toBe(1000);
    });

    it("selects no Description and no Task Link embeds", async () => {
        respond = (request) =>
            request.table === "tasks"
                ? paged(request, [boardRow(0)])
                : paged(request, []);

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
                source: { archived_at: null },
                source_task_id: "elsewhere-1",
                target_task_id: "task-0",
            },
            {
                source: { archived_at: "2026-11-02T00:00:00.000Z" },
                source_task_id: "archived-1",
                target_task_id: "task-1",
            },
        ];
        respond = (request) =>
            request.table === "tasks"
                ? paged(request, [boardRow(0), boardRow(1)])
                : paged(request, blockerLinks);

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

    it("skips the blockers lookup for an empty Board", async () => {
        const { tasks } = await fetchBoardTasks("board-1");

        expect(tasks).toEqual([]);
        expect(requests.some((request) => request.table === "task_links")).toBe(
            false
        );
    });
});

describe("fetchProjectTasks", () => {
    it("pages the Project list too, archived Tasks included on request", async () => {
        const rows = Array.from({ length: 1001 }, (_, index) =>
            boardRow(index)
        );
        respond = (request) =>
            request.table === "tasks"
                ? paged(request, rows)
                : paged(request, []);

        const tasks = await fetchProjectTasks("project-1", {
            includeArchived: true,
        });

        expect(tasks).toHaveLength(1001);
        const listRequests = requests.filter(
            (request) => request.table === "tasks"
        );
        expect(listRequests).toHaveLength(2);
        expect(
            listRequests.some((request) =>
                request.calls.some(
                    (call) =>
                        call.method === "is" && call.args[0] === "archived_at"
                )
            )
        ).toBe(false);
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
    it("lists a Task once when a new Task pushed it onto the next page mid-read", async () => {
        const rows = Array.from({ length: 1000 }, (_, index) => teamRow(index));
        respond = (request) => {
            if (request.table !== "tasks") return paged(request, []);
            const range = argumentsOf(request, "range") as [number, number];
            // Newest first: a Task created mid-read shifts the last Task of
            // page one onto page two.
            return range[0] === 0
                ? paged(request, rows)
                : { data: [teamRow(999)], error: null };
        };

        const tasks = await fetchTeamTasks("team-1");

        expect(tasks).toHaveLength(1000);
        expect(new Set(tasks.map((task) => task.id)).size).toBe(1000);
    });
});
