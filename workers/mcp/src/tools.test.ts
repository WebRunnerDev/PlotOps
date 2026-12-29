import { describe, expect, it } from "vitest";

import { scriptedSupabase, TASK_ID } from "./scripted-supabase.test-helper.ts";
import { TASK_DETAIL_SELECT } from "./selects.ts";
import { ToolInputError } from "./tool-io.ts";
import { callTool, toolListPayload } from "./tools/registry.ts";

describe("tool input validation", () => {
    const context = {
        clientId: null,
        supabase: {} as never,
        user: { id: "user-1" } as never,
    };

    it("rejects unknown tools", async () => {
        await expect(callTool("explode", {}, context)).rejects.toBeInstanceOf(
            ToolInputError
        );
    });

    it("requires a UUID board_id for create_task", async () => {
        await expect(
            callTool("create_task", { board_id: "nope", title: "Hi" }, context)
        ).rejects.toBeInstanceOf(ToolInputError);
    });

    it("does not accept author_id or PR fields on update_task", async () => {
        await expect(
            callTool(
                "update_task",
                {
                    author_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                    task_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                },
                context
            )
        ).rejects.toBeInstanceOf(ToolInputError);
    });
});

const REMOVED_TASK_COLUMNS = ["branch_name", "pr_number", "pr_state", "pr_url"];
const GIT_LINKS = [
    {
        branch_name: "feat/web",
        pr_number: 12,
        pr_state: "open",
        pr_url: "https://github.com/acme/web/pull/12",
        repository: {
            github_full_name: "acme/web",
            github_html_url: "https://github.com/acme/web",
        },
        repository_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    },
];

function contextWith(supabase: never) {
    return { clientId: null, supabase, user: { id: "user-1" } as never };
}

function fakeQuery(table: string) {
    const data = rowsFor(table);
    const query: object = Object.assign(
        Promise.resolve({ data, error: null }),
        {
            eq: () => query,
            in: () => query,
            is: () => query,
            limit: () => query,
            or: () => query,
            order: () => query,
            range: () => query,
            single: () => Promise.resolve({ data: data[0], error: null }),
        }
    );
    return query;
}

function fakeSupabase() {
    const selects: { columns: string; table: string }[] = [];
    const rpcs: { args?: Record<string, unknown>; fn: string }[] = [];

    const supabase = {
        auth: {},
        from: (table: string) => ({
            select: (columns: string) => {
                selects.push({ columns, table });
                return fakeQuery(table);
            },
        }),
        rpc: (fn: string, args?: Record<string, unknown>) => {
            rpcs.push({ args, fn });
            return Promise.resolve({ data: TASK_ID, error: null });
        },
    };
    return { rpcs, selects, supabase: supabase as never };
}

function rowsFor(table: string) {
    return table === "tasks"
        ? [{ git_links: GIT_LINKS, id: TASK_ID, task_key: "WEB-1" }]
        : [];
}

/** Top-level columns only: embedded resources `alias:table(...)` are dropped. */
function taskColumns(select: string): string[] {
    return select
        .replaceAll(/\w+:\w+\((?:[^()]|\([^()]*\))*\)/g, "")
        .split(",")
        .map((column) => column.trim())
        .filter(Boolean);
}

describe("tools on the multi-repo schema", () => {
    it("does not select columns dropped from tasks", () => {
        const columns = taskColumns(TASK_DETAIL_SELECT);
        for (const removed of REMOVED_TASK_COLUMNS) {
            expect(columns).not.toContain(removed);
        }
        expect(TASK_DETAIL_SELECT).toContain("git_links:task_git_links(");
        expect(TASK_DETAIL_SELECT).toContain(
            "repository:project_repositories("
        );
    });

    it("get_task returns git links per Repository", async () => {
        const fake = fakeSupabase();
        const result = await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const payload = JSON.parse(result.text) as {
            task: { git_links: unknown };
        };
        expect(payload.task.git_links).toEqual(GIT_LINKS);
        expect(fake.selects[0]).toEqual({
            columns: TASK_DETAIL_SELECT,
            table: "tasks",
        });
    });

    it("get_task returns git naming built from the task key", async () => {
        const fake = fakeSupabase();
        const result = await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const payload = JSON.parse(result.text) as {
            git: { branch: string; pr_title: string; task_key: string };
        };
        expect(payload.git).toMatchObject({
            branch: "feat/WEB-1",
            pr_title: "WEB-1",
            task_key: "WEB-1",
        });
    });

    it("change_status returns git naming for the moved task", async () => {
        const fake = scriptedSupabase({
            tasks: [
                { task_key: "WEB-9", task_type: "bug", title: "Crash on save" },
            ],
        });
        const result = await callTool(
            "change_status",
            { column_id: "in_progress", task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const payload = JSON.parse(result.text) as {
            column_id: string;
            git: { branch: string };
        };
        expect(payload.column_id).toBe("in_progress");
        expect(payload.git.branch).toBe("fix/WEB-9-crash-on-save");
        expect(fake.queries[0]?.filters).toContainEqual(["eq", "id", TASK_ID]);
    });

    it("tells agents to put the task key in git names", async () => {
        const { SERVER_INSTRUCTIONS } = await import("./mcp.ts");
        expect(SERVER_INSTRUCTIONS).toMatch(/task_key.*branch.*commit.*PR/s);
        for (const name of ["get_task", "create_task", "change_status"]) {
            expect(await toolText(name)).toMatch(/`git`/);
        }
    });

    it("update_task refuses git fields, naming them, and calls no RPC", async () => {
        const fake = fakeSupabase();
        await expect(
            callTool(
                "update_task",
                {
                    branch_name: "feat/x",
                    pr_number: 7,
                    pr_state: "merged",
                    pr_url: "https://github.com/acme/web/pull/7",
                    repository_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                    task_id: TASK_ID,
                    title: "Renamed",
                },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            "update_task does not take branch_name, pr_number, pr_state, pr_url, repository_id;"
        );
        expect(fake.rpcs).toEqual([]);
    });
});

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PARENT_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OTHER_PARENT_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const OWNER_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

function payloadOf<T>(result: { text: string }): T {
    return JSON.parse(result.text) as T;
}

describe("rich text descriptions", () => {
    it("rejects Markdown descriptions with an HTML hint", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await expect(
            callTool(
                "create_task",
                {
                    board_id: TASK_ID,
                    description: "## Goal\n\n- one\n- two",
                    title: "Hi",
                },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(/looks like Markdown[\s\S]*NOT Markdown/);
        expect(fake.rpcs).toEqual([]);
    });

    it("rejects Markdown in update_task and add_comment", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "update_task",
                { description: "Fix **this** now", task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
        await expect(
            callTool(
                "add_comment",
                { body: "1. first\n2. second", task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
    });

    it("accepts HTML and plain prose", async () => {
        for (const description of [
            "<h2>Goal</h2><ul><li><p>one</p></li></ul>",
            "Just a sentence about the bug.",
        ]) {
            const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
            await callTool(
                "create_task",
                { board_id: TASK_ID, description, title: "Hi" },
                contextWith(fake.supabase)
            );
            expect(fake.rpcs[0]?.args?.p_options).toEqual({ description });
        }
    });

    it("tells agents about the editor format in schemas and instructions", async () => {
        const { SERVER_INSTRUCTIONS } = await import("./mcp.ts");
        expect(await toolText("create_task", "description")).toMatch(
            /NOT Markdown/
        );
        expect(await toolText("update_task", "description")).toMatch(
            /NOT Markdown/
        );
        expect(await toolText("add_comment", "body")).toMatch(/NOT Markdown/);
        expect(SERVER_INSTRUCTIONS).toMatch(/NOT Markdown/);
        expect(SERVER_INSTRUCTIONS).toMatch(/list_members/);
        expect(SERVER_INSTRUCTIONS).toMatch(/link_tasks/);
    });
});

/** A tool's description, or one of its fields' schema description. */
async function toolText(name: string, field?: string): Promise<string> {
    const tool = toolListPayload().tools.find((item) => item.name === name)!;
    if (!field) return tool.description;
    const properties = tool.inputSchema.properties as Record<
        string,
        { description?: string }
    >;
    return properties[field]?.description ?? "";
}

describe("Sprint or Backlog in tool guidance", () => {
    it('initialize instructions tell agents to pass sprint_id "active" when the user asks for work now', async () => {
        const { SERVER_INSTRUCTIONS } = await import("./mcp.ts");
        expect(SERVER_INSTRUCTIONS).toMatch(/work now[^\n]*sprint_id "active"/);
    });

    it.each([
        {
            source: "initialize instructions",
            text: async () => {
                const { SERVER_INSTRUCTIONS } = await import("./mcp.ts");
                return SERVER_INSTRUCTIONS;
            },
        },
        {
            source: "create_task sprint_id",
            text: () => toolText("create_task", "sprint_id"),
        },
    ])(
        "$source tell agents, when it is unclear the work is for now, to omit sprint_id and report where the Task landed",
        async ({ text }) => {
            expect(await text()).toMatch(
                /unclear[^\n]*omit[^\n]*tell the user where the Task landed \(the result's task\.sprint; null = Backlog\)[^\n]*moved to the Active Sprint/
            );
        }
    );

    it.each(["create_task", "update_task"])(
        '%s sprint_id takes "active" for the Board\'s Active Sprint',
        async (name) => {
            expect(await toolText(name, "sprint_id")).toMatch(
                /"active".*Active Sprint/s
            );
        }
    );

    it("list_sprints tells agents a Closed Sprint keeps its completed Tasks for list_tasks", async () => {
        expect(await toolText("list_sprints")).toMatch(
            /Closed Sprint keeps its completed Tasks.*list_tasks/s
        );
    });

    it("TASK_DETAIL_SELECT embeds the Task's Sprint (id, name, state)", () => {
        expect(TASK_DETAIL_SELECT).toContain("sprint:sprints(id, name, state)");
    });

    it("create_task returns the new Task read with TASK_DETAIL_SELECT", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "create_task",
            { board_id: BOARD_ID, title: "Hi" },
            contextWith(fake.supabase)
        );
        expect(fake.queries).toEqual([
            {
                filters: [["eq", "id", TASK_ID]],
                select: TASK_DETAIL_SELECT,
                table: "tasks",
            },
        ]);
    });
});

describe("task structure fields", () => {
    it("create_task with parent_id creates the Subtask in one create_task call", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "create_task",
            { board_id: TASK_ID, parent_id: PARENT_ID, title: "Child" },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs).toEqual([
            {
                args: {
                    p_board_id: TASK_ID,
                    p_options: { parent_id: PARENT_ID },
                    p_title: "Child",
                },
                fn: "create_task",
            },
        ]);
    });

    it("create_task refuses a Subtask that also carries epic_id", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "create_task",
                {
                    board_id: TASK_ID,
                    epic_id: OTHER_PARENT_ID,
                    parent_id: PARENT_ID,
                    title: "Child",
                },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
        expect(fake.rpcs).toEqual([]);
    });

    it("update_task re-parents by clearing the old parent first", async () => {
        const fake = scriptedSupabase({
            tasks: [{ id: TASK_ID, parent_id: OTHER_PARENT_ID }],
        });
        await callTool(
            "update_task",
            { parent_id: PARENT_ID, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs).toEqual([
            { args: { p_task_id: TASK_ID }, fn: "clear_task_parent" },
            {
                args: { p_child_id: TASK_ID, p_parent_id: PARENT_ID },
                fn: "set_task_parent",
            },
        ]);
    });

    it("update_task parent_id null only clears the parent", async () => {
        const fake = scriptedSupabase({
            tasks: [{ id: TASK_ID, parent_id: PARENT_ID }],
        });
        await callTool(
            "update_task",
            { parent_id: null, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs.map((call) => call.fn)).toEqual(["clear_task_parent"]);
    });

    it("link_tasks validates kind and calls create_task_link", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "link_tasks",
                {
                    kind: "parent_of",
                    source_task_id: TASK_ID,
                    target_task_id: PARENT_ID,
                },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);

        await callTool(
            "link_tasks",
            {
                kind: "blocks",
                source_task_id: TASK_ID,
                target_task_id: PARENT_ID,
            },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs).toEqual([
            {
                args: {
                    p_kind: "blocks",
                    p_source_task_id: TASK_ID,
                    p_target_task_id: PARENT_ID,
                },
                fn: "create_task_link",
            },
        ]);
    });

    it("get_task reports links from the task's point of view", async () => {
        const blocker = { id: PARENT_ID, task_key: "WEB-2" };
        const related = { id: OTHER_PARENT_ID, task_key: "WEB-3" };
        const fake = scriptedSupabase({
            task_comments: [],
            task_labels: [],
            task_links: [
                {
                    id: "link-1",
                    kind: "blocks",
                    source: blocker,
                    source_task_id: PARENT_ID,
                    target: { id: TASK_ID },
                    target_task_id: TASK_ID,
                },
                {
                    id: "link-2",
                    kind: "relates_to",
                    source: { id: TASK_ID },
                    source_task_id: TASK_ID,
                    target: related,
                    target_task_id: OTHER_PARENT_ID,
                },
            ],
            tasks: [
                {
                    epic_id: null,
                    id: TASK_ID,
                    parent_id: null,
                    task_key: "WEB-1",
                    task_type: "task",
                },
            ],
        });
        const result = await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const payload = JSON.parse(result.text) as {
            epic: unknown;
            links: unknown[];
            parent: unknown;
        };
        expect(payload.parent).toBeNull();
        expect(payload.epic).toBeNull();
        expect(payload.links).toEqual([
            {
                kind: "blocks",
                link_id: "link-1",
                relation: "blocked_by",
                task: blocker,
            },
            {
                kind: "relates_to",
                link_id: "link-2",
                relation: "relates_to",
                task: related,
            },
        ]);
    });
});

describe("list_members", () => {
    it("returns the Team Owner and Members with assignable user ids", async () => {
        const fake = scriptedSupabase({
            profiles: [
                {
                    first_name: "Olga",
                    id: OWNER_ID,
                    last_name: "Owner",
                    username: "olga",
                },
            ],
            projects: [
                { id: TASK_ID, team: { owner_id: OWNER_ID }, team_id: "t1" },
            ],
            team_members: [
                {
                    profile: {
                        first_name: null,
                        id: USER_A,
                        last_name: null,
                        username: "alex",
                    },
                    role: "contributor",
                    user_id: USER_A,
                },
                { profile: null, role: "admin", user_id: OWNER_ID },
            ],
        });
        const result = await callTool(
            "list_members",
            { project_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(JSON.parse(result.text)).toEqual({
            members: [
                {
                    is_owner: false,
                    name: "alex",
                    role: "contributor",
                    user_id: USER_A,
                    username: "alex",
                },
                {
                    is_owner: true,
                    name: "Olga Owner",
                    role: "owner",
                    user_id: OWNER_ID,
                    username: "olga",
                },
            ],
        });
        const members = fake.queries.find((q) => q.table === "team_members");
        expect(members?.filters).toContainEqual(["eq", "team_id", "t1"]);
    });
});

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID = "22222222-2222-4222-8222-222222222222";
const SPRINT_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_SPRINT_ID = "36363636-3636-4636-8636-363636363636";
const DRAFT_SPRINT_ID = "37373737-3737-4737-8737-373737373737";
const LABEL_ID = "44444444-4444-4444-8444-444444444444";
/** The Epic badge colours, as the app offers them. */
const EPIC_COLOR_LIST =
    "blue, gray, green, orange, pink, purple, red, teal, yellow";

/** Boards on which `sprint_id: "active"` names no single Sprint. */
const SPRINT_ACTIVE_REFUSALS = [
    {
        board: "no open Sprint",
        message: "The Board has no open Sprint: put the Task in the Backlog",
        openSprints: [],
    },
    {
        board: "only Draft Sprints",
        message: `The Board has no Active Sprint; pass a Draft Sprint's id as sprint_id, or put the Task in the Backlog: ${SPRINT_ID} (Sprint 5), ${OTHER_SPRINT_ID} (Mobile 3)`,
        openSprints: [
            { id: SPRINT_ID, name: "Sprint 5", state: "draft" },
            { id: OTHER_SPRINT_ID, name: "Mobile 3", state: "draft" },
        ],
    },
    {
        board: "two Active Sprints and a Draft",
        message: `The Board has 2 Active Sprints; pass one id as sprint_id: ${SPRINT_ID} (Sprint 4), ${OTHER_SPRINT_ID} (Mobile 2)`,
        openSprints: [
            { id: SPRINT_ID, name: "Sprint 4", state: "active" },
            { id: DRAFT_SPRINT_ID, name: "Sprint 5", state: "draft" },
            { id: OTHER_SPRINT_ID, name: "Mobile 2", state: "active" },
        ],
    },
];

describe("Labels and Sprints (#517)", () => {
    it("list_labels returns the Project's Labels", async () => {
        const label = {
            color: "red",
            custom_color: null,
            id: LABEL_ID,
            name: "bug",
        };
        const fake = scriptedSupabase({ labels: [label] });
        const result = await callTool(
            "list_labels",
            { project_id: PROJECT_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf(result)).toEqual({ labels: [label] });
        expect(fake.queries[0]?.filters).toContainEqual([
            "eq",
            "project_id",
            PROJECT_ID,
        ]);
    });

    it("create_label inserts a preset-coloured Label", async () => {
        const fake = scriptedSupabase({
            labels: [{ color: "green", id: LABEL_ID, name: "ui" }],
        });
        const result = await callTool(
            "create_label",
            { color: "green", name: " ui ", project_id: PROJECT_ID },
            contextWith(fake.supabase)
        );
        expect(fake.writes[0]).toMatchObject({
            op: "insert",
            table: "labels",
            values: { color: "green", name: "ui", project_id: PROJECT_ID },
        });
        expect(payloadOf(result)).toEqual({
            label: { color: "green", id: LABEL_ID, name: "ui" },
        });
    });

    it("create_label refuses an unknown colour before writing", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "create_label",
                { color: "#ff0000", name: "ui", project_id: PROJECT_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
        expect(fake.writes).toEqual([]);
    });

    it("create_label names the Role when RLS refuses it", async () => {
        const fake = scriptedSupabase(
            {},
            {
                writeErrors: {
                    labels: {
                        code: "42501",
                        message:
                            'new row violates row-level security policy for table "labels"',
                    },
                },
            }
        );
        await expect(
            callTool(
                "create_label",
                { color: "green", name: "ui", project_id: PROJECT_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Only Manager+ can create Labels");
    });

    it("list_sprints returns a Board's Sprints with state and dates", async () => {
        const sprint = {
            ends_on: "2026-12-20",
            id: SPRINT_ID,
            name: "Sprint 4",
            starts_on: "2026-12-07",
            state: "active",
        };
        const fake = scriptedSupabase({ sprints: [sprint] });
        const result = await callTool(
            "list_sprints",
            { board_id: BOARD_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf(result)).toEqual({ sprints: [sprint] });
        expect(fake.queries[0]?.filters).toContainEqual([
            "eq",
            "board_id",
            BOARD_ID,
        ]);
    });

    it("list_sprints pages past the newest 100 with offset, like list_tasks", async () => {
        const fake = scriptedSupabase({ sprints: [] });
        await callTool(
            "list_sprints",
            { board_id: BOARD_ID, offset: 100 },
            contextWith(fake.supabase)
        );
        expect(fake.queries[0]?.filters).toContainEqual(["range", 100, 199]);
    });

    it("create_task passes label_ids, deadline and estimate to the RPC", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "create_task",
            {
                board_id: BOARD_ID,
                deadline: "2026-12-31",
                estimate: 5,
                label_ids: [LABEL_ID],
                title: "Hi",
            },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs[0]?.args?.p_options).toEqual({
            deadline: "2026-12-31",
            estimate: 5,
            label_ids: [LABEL_ID],
        });
    });

    it('create_task sprint_id "active" puts the Task in the Board\'s Active Sprint', async () => {
        const fake = scriptedSupabase({
            sprints: [{ id: SPRINT_ID, name: "Sprint 4", state: "active" }],
            tasks: [{ id: TASK_ID }],
        });
        await callTool(
            "create_task",
            { board_id: BOARD_ID, sprint_id: "active", title: "Hi" },
            contextWith(fake.supabase)
        );
        const sprints = fake.queries.find((q) => q.table === "sprints");
        expect(sprints?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "board_id", BOARD_ID],
                ["in", "state", ["active", "draft"]],
            ])
        );
        expect(fake.rpcs[0]?.args?.p_options).toEqual({
            sprint_id: SPRINT_ID,
        });
    });

    it.each(SPRINT_ACTIVE_REFUSALS)(
        'create_task sprint_id "active" on a Board with $board is refused before the RPC, naming the way out',
        async ({ message, openSprints }) => {
            const fake = scriptedSupabase({ sprints: openSprints });
            await expect(
                callTool(
                    "create_task",
                    { board_id: BOARD_ID, sprint_id: "active", title: "Hi" },
                    contextWith(fake.supabase)
                )
            ).rejects.toThrow(new ToolInputError(message));
            expect(fake.rpcs).toEqual([]);
        }
    );

    it("create_task refuses a non-Fibonacci estimate before the RPC", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "create_task",
                { board_id: BOARD_ID, estimate: 4, title: "Hi" },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(/1, 2, 3, 5, 8, 13, 21/);
        expect(fake.rpcs).toEqual([]);
    });

    it("create_task and update_task take a deadline only as a real YYYY-MM-DD date", async () => {
        // Postgres `::date` would read all of these as some date.
        for (const deadline of [
            "tomorrow",
            "epoch",
            "infinity",
            "05/12/2026",
            "20261231",
            "2026-02-30",
        ]) {
            const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
            await expect(
                callTool(
                    "create_task",
                    { board_id: BOARD_ID, deadline, title: "Hi" },
                    contextWith(fake.supabase)
                )
            ).rejects.toThrow(
                new ToolInputError("deadline must be YYYY-MM-DD")
            );
            await expect(
                callTool(
                    "update_task",
                    { deadline, task_id: TASK_ID },
                    contextWith(fake.supabase)
                )
            ).rejects.toThrow(
                new ToolInputError("deadline must be YYYY-MM-DD")
            );
            expect(fake.rpcs).toEqual([]);
        }

        const leapDay = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "update_task",
            { deadline: "2028-02-29", task_id: TASK_ID },
            contextWith(leapDay.supabase)
        );
        expect(leapDay.rpcs[0]?.args?.p_patch).toEqual({
            deadline: "2028-02-29",
        });
    });

    it("update_task moves a Task into a Sprint at the end of it", async () => {
        const fake = scriptedSupabase({
            tasks: [{ id: TASK_ID, sprint_position: 6 }],
        });
        await callTool(
            "update_task",
            { sprint_id: SPRINT_ID, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs).toEqual([
            {
                args: {
                    p_updates: [
                        {
                            sprintId: SPRINT_ID,
                            sprintPosition: 7,
                            taskId: TASK_ID,
                        },
                    ],
                },
                fn: "assign_tasks_to_sprint",
            },
        ]);
    });

    it('update_task sprint_id "active" moves the Task into the Active Sprint of its own Board', async () => {
        const fake = scriptedSupabase({
            sprints: [{ id: SPRINT_ID, name: "Sprint 4", state: "active" }],
            tasks: [{ board_id: BOARD_ID, id: TASK_ID, sprint_position: 6 }],
        });
        await callTool(
            "update_task",
            { sprint_id: "active", task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const board = fake.queries.find(
            (q) => q.table === "tasks" && q.select === "board_id"
        );
        expect(board?.filters).toContainEqual(["eq", "id", TASK_ID]);
        const sprints = fake.queries.find((q) => q.table === "sprints");
        expect(sprints?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "board_id", BOARD_ID],
                ["in", "state", ["active", "draft"]],
            ])
        );
        expect(fake.rpcs).toEqual([
            {
                args: {
                    p_updates: [
                        {
                            sprintId: SPRINT_ID,
                            sprintPosition: 7,
                            taskId: TASK_ID,
                        },
                    ],
                },
                fn: "assign_tasks_to_sprint",
            },
        ]);
    });

    it('update_task with parent_id and sprint_id "active" reads the Board after linking the parent', async () => {
        const fake = scriptedSupabase({
            sprints: [{ id: SPRINT_ID, name: "Sprint 4", state: "active" }],
            tasks: [
                {
                    board_id: BOARD_ID,
                    id: TASK_ID,
                    parent_id: null,
                    sprint_position: 6,
                },
            ],
        });
        await callTool(
            "update_task",
            { parent_id: PARENT_ID, sprint_id: "active", task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        // The new parent may move the Task to its Board: read it after.
        expect(fake.calls.indexOf("rpc set_task_parent")).toBeLessThan(
            fake.calls.indexOf("select tasks board_id")
        );
        expect(fake.rpcs.at(-1)).toEqual({
            args: {
                p_updates: [
                    {
                        sprintId: SPRINT_ID,
                        sprintPosition: 7,
                        taskId: TASK_ID,
                    },
                ],
            },
            fn: "assign_tasks_to_sprint",
        });
    });

    it.each(SPRINT_ACTIVE_REFUSALS)(
        'update_task title with sprint_id "active" on a Board with $board says the title was saved and the Sprint change refused',
        async ({ message, openSprints }) => {
            const fake = scriptedSupabase({
                sprints: openSprints,
                tasks: [{ board_id: BOARD_ID, id: TASK_ID }],
            });
            await expect(
                callTool(
                    "update_task",
                    { sprint_id: "active", task_id: TASK_ID, title: "Hi" },
                    contextWith(fake.supabase)
                )
            ).rejects.toThrow(
                new Error(
                    `Saved title; only the Sprint change was refused: ${message}`
                )
            );
            expect(fake.rpcs.map((rpc) => rpc.fn)).toEqual([
                "update_task_details",
            ]);
        }
    );

    it("update_task says which fields were saved when the Sprint change is refused", async () => {
        const fake = scriptedSupabase(
            { tasks: [{ id: TASK_ID }] },
            {
                rpcErrors: {
                    assign_tasks_to_sprint: {
                        code: "P0001",
                        message: "Sprint is closed",
                    },
                },
            }
        );
        await expect(
            callTool(
                "update_task",
                {
                    label_ids: [LABEL_ID],
                    priority: "high",
                    sprint_id: SPRINT_ID,
                    task_id: TASK_ID,
                },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            new Error(
                "Saved priority, label_ids; only the Sprint change was refused: Sprint is closed"
            )
        );

        // Nothing else in the call: the refusal is the whole answer.
        const sprintOnly = scriptedSupabase(
            { tasks: [{ id: TASK_ID }] },
            {
                rpcErrors: {
                    assign_tasks_to_sprint: {
                        code: "P0001",
                        message: "Sprint is closed",
                    },
                },
            }
        );
        await expect(
            callTool(
                "update_task",
                { sprint_id: SPRINT_ID, task_id: TASK_ID },
                contextWith(sprintOnly.supabase)
            )
        ).rejects.toThrow(new Error("Sprint is closed"));
    });

    it("update_task sprint_id null sends the Task to the Backlog", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "update_task",
            { sprint_id: null, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs).toEqual([
            {
                args: {
                    p_updates: [
                        {
                            sprintId: null,
                            sprintPosition: null,
                            taskId: TASK_ID,
                        },
                    ],
                },
                fn: "assign_tasks_to_sprint",
            },
        ]);
    });

    it("list_tasks filters by Sprint, Label, type and priority", async () => {
        const fake = scriptedSupabase({ tasks: [] });
        await callTool(
            "list_tasks",
            {
                label_id: LABEL_ID,
                priority: "high",
                project_id: PROJECT_ID,
                sprint_id: SPRINT_ID,
                task_type: "bug",
            },
            contextWith(fake.supabase)
        );
        const query = fake.queries[0]!;
        expect(query.select).toContain("task_labels!inner(label_id)");
        expect(query.filters).toEqual(
            expect.arrayContaining([
                ["eq", "sprint_id", SPRINT_ID],
                ["eq", "task_labels.label_id", LABEL_ID],
                ["eq", "task_type", "bug"],
                ["eq", "priority", "high"],
            ])
        );
    });

    it("list_tasks backlog lists Tasks outside any Sprint", async () => {
        const fake = scriptedSupabase({ tasks: [] });
        await callTool(
            "list_tasks",
            { backlog: true, board_id: BOARD_ID },
            contextWith(fake.supabase)
        );
        expect(fake.queries[0]?.filters).toContainEqual([
            "is",
            "sprint_id",
            null,
        ]);
        await expect(
            callTool(
                "list_tasks",
                { backlog: true, board_id: BOARD_ID, sprint_id: SPRINT_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
    });
});

const COMMENT_ID = "55555555-5555-4555-8555-555555555555";

describe("archive, restore and own comments (#518)", () => {
    const archivedTask = {
        archived_at: "2026-12-01T10:00:00Z",
        board_id: BOARD_ID,
        id: TASK_ID,
        status: "todo",
    };

    it("archive_task archives through archive_tasks", async () => {
        const fake = scriptedSupabase({}, { rpcData: { archive_tasks: 2 } });
        const result = await callTool(
            "archive_task",
            { task_ids: [TASK_ID, PARENT_ID, TASK_ID] },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs).toEqual([
            { args: { p_task_ids: [TASK_ID, PARENT_ID] }, fn: "archive_tasks" },
        ]);
        expect(payloadOf(result)).toEqual({
            archived_count: 2,
            task_ids: [TASK_ID, PARENT_ID],
        });
    });

    it("archive_task needs at least one Task id", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "archive_task",
                { task_ids: [] },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
        expect(fake.rpcs).toEqual([]);
    });

    it("archive_task refuses 101 Task ids before any call", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "archive_task",
                { task_ids: Array.from({ length: 101 }, () => TASK_ID) },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            "task_ids must be an array of 1 to 100 strings, not an array"
        );
        expect(fake.rpcs).toEqual([]);
    });

    it("restore_task puts the Task back on its Board, at the end of its column", async () => {
        const fake = scriptedSupabase({
            board_columns: [{ id: "todo" }, { id: "done" }],
            tasks: [
                {
                    archived_at: "2026-12-01T10:00:00Z",
                    board_id: BOARD_ID,
                    id: TASK_ID,
                    position: 3,
                    status: "in_review",
                },
            ],
        });
        await callTool(
            "restore_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const restore = fake.writes.find((write) => write.table === "tasks");
        // A column the Board no longer has falls back to its first column;
        // no sprint_id: a restored Task lands in the Backlog.
        expect(restore).toMatchObject({
            op: "update",
            values: { archived_at: null, position: 4, status: "todo" },
        });
        expect(restore?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "id", TASK_ID],
                ["not", "archived_at", "is", null],
            ])
        );
    });

    it("archive_task names the Role when archive_tasks refuses it", async () => {
        const fake = scriptedSupabase(
            {},
            {
                rpcErrors: {
                    archive_tasks: {
                        code: "42501",
                        message: "Only managers can archive tasks",
                    },
                },
            }
        );
        await expect(
            callTool(
                "archive_task",
                { task_ids: [TASK_ID] },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(new Error("Only Manager+ can archive Tasks"));
    });

    it("restore_task names the Role when the archive guard refuses it", async () => {
        // A Contributor passes RLS; the archive guard trigger raises.
        const fake = scriptedSupabase(
            {
                board_columns: [{ id: "todo" }],
                tasks: [archivedTask],
            },
            {
                writeErrors: {
                    tasks: {
                        code: "42501",
                        message: "Only managers can restore tasks",
                    },
                },
            }
        );
        await expect(
            callTool(
                "restore_task",
                { task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(new Error("Only Manager+ can restore Tasks"));
    });

    it("restore_task reports a restore RLS filtered out instead of claiming success", async () => {
        // A Viewer's update matches no row and returns no error.
        const fake = scriptedSupabase({
            board_columns: [{ id: "todo" }],
            tasks: [archivedTask],
            "tasks:update": [],
        });
        await expect(
            callTool(
                "restore_task",
                { task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(new Error("Only Manager+ can restore Tasks"));
    });

    it("restore_task refuses a Task that is not archived", async () => {
        const fake = scriptedSupabase({
            tasks: [{ archived_at: null, board_id: BOARD_ID, id: TASK_ID }],
        });
        await expect(
            callTool(
                "restore_task",
                { task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Task is not archived");
        expect(fake.writes).toEqual([]);
    });

    it("get_task leaves archived Tasks out unless include_archived", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.queries[0]?.filters).toContainEqual([
            "is",
            "archived_at",
            null,
        ]);

        const withArchived = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "get_task",
            { include_archived: true, task_id: TASK_ID },
            contextWith(withArchived.supabase)
        );
        expect(withArchived.queries[0]?.filters).not.toContainEqual([
            "is",
            "archived_at",
            null,
        ]);
    });

    it("update_comment edits only the caller's own comment", async () => {
        const fake = scriptedSupabase({ task_comments: [{ id: COMMENT_ID }] });
        await callTool(
            "update_comment",
            { body: "<p>Fixed</p>", comment_id: COMMENT_ID },
            contextWith(fake.supabase)
        );
        expect(fake.writes[0]).toMatchObject({
            op: "update",
            table: "task_comments",
            values: { body: "<p>Fixed</p>" },
        });
        expect(fake.writes[0]?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "id", COMMENT_ID],
                ["eq", "author_id", "user-1"],
            ])
        );
    });

    it("update_comment rejects Markdown and reports a comment it cannot edit", async () => {
        const markdown = scriptedSupabase({});
        await expect(
            callTool(
                "update_comment",
                { body: "**bold** claim", comment_id: COMMENT_ID },
                contextWith(markdown.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
        expect(markdown.writes).toEqual([]);

        const notMine = scriptedSupabase({ task_comments: [] });
        await expect(
            callTool(
                "update_comment",
                { body: "<p>Fixed</p>", comment_id: COMMENT_ID },
                contextWith(notMine.supabase)
            )
        ).rejects.toThrow(/not found or not yours/);
    });

    it("delete_comment deletes only the caller's own comment", async () => {
        const fake = scriptedSupabase({ task_comments: [{ id: COMMENT_ID }] });
        await callTool(
            "delete_comment",
            { comment_id: COMMENT_ID },
            contextWith(fake.supabase)
        );
        expect(fake.writes[0]).toMatchObject({
            op: "delete",
            table: "task_comments",
        });
        expect(fake.writes[0]?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "id", COMMENT_ID],
                ["eq", "author_id", "user-1"],
            ])
        );

        const notMine = scriptedSupabase({ task_comments: [] });
        await expect(
            callTool(
                "delete_comment",
                { comment_id: COMMENT_ID },
                contextWith(notMine.supabase)
            )
        ).rejects.toThrow(/not found or not yours/);
    });
});

const FIELD_STEPS = "66666666-6666-4666-8666-666666666666";
const FIELD_NOTES = "77777777-7777-4777-8777-777777777777";

describe("Custom field values (#519)", () => {
    const steps = {
        applies_to: ["bug"],
        id: FIELD_STEPS,
        name: "Steps to reproduce",
        position: 0,
        project_id: PROJECT_ID,
        system_key: null,
    };
    const notes = {
        applies_to: ["story"],
        id: FIELD_NOTES,
        name: "Story notes",
        position: 1,
        project_id: PROJECT_ID,
        system_key: null,
    };
    const bug = {
        archived_at: null,
        id: TASK_ID,
        project_id: PROJECT_ID,
        task_type: "bug",
    };

    it("list_custom_fields returns the Project's definitions without system rows", async () => {
        // Shaped like the select: id, name, applies_to, position.
        const row = {
            applies_to: steps.applies_to,
            id: steps.id,
            name: steps.name,
            position: steps.position,
        };
        const fake = scriptedSupabase({ custom_field_definitions: [row] });
        const result = await callTool(
            "list_custom_fields",
            { project_id: PROJECT_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf(result)).toEqual({
            custom_fields: [
                {
                    applies_to: ["bug"],
                    id: FIELD_STEPS,
                    name: "Steps to reproduce",
                    position: 0,
                },
            ],
        });
        expect(fake.queries[0]?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "project_id", PROJECT_ID],
                ["is", "system_key", null],
            ])
        );
    });

    it("get_task returns the values of the fields that apply to its type", async () => {
        const fake = scriptedSupabase({
            custom_field_definitions: [steps, notes],
            task_custom_field_values: [
                { field_id: FIELD_STEPS, value: "Open the drawer" },
                { field_id: FIELD_NOTES, value: "Hidden for a bug" },
            ],
            tasks: [bug],
        });
        const result = await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(
            payloadOf<{ custom_fields: unknown }>(result).custom_fields
        ).toEqual([
            {
                field_id: FIELD_STEPS,
                name: "Steps to reproduce",
                value: "Open the drawer",
            },
        ]);
    });

    it("set_custom_field upserts the value like the Task drawer", async () => {
        const fake = scriptedSupabase({
            custom_field_definitions: [steps],
            tasks: [bug],
        });
        await callTool(
            "set_custom_field",
            { field_id: FIELD_STEPS, task_id: TASK_ID, value: " 1. Open " },
            contextWith(fake.supabase)
        );
        expect(fake.writes).toEqual([
            expect.objectContaining({
                op: "upsert",
                options: { onConflict: "task_id,field_id" },
                table: "task_custom_field_values",
                values: {
                    field_id: FIELD_STEPS,
                    task_id: TASK_ID,
                    value: "1. Open",
                },
            }),
        ]);
    });

    it("set_custom_field with an empty value clears it", async () => {
        const fake = scriptedSupabase({
            custom_field_definitions: [steps],
            tasks: [bug],
        });
        await callTool(
            "set_custom_field",
            { field_id: FIELD_STEPS, task_id: TASK_ID, value: "  " },
            contextWith(fake.supabase)
        );
        expect(fake.writes[0]).toMatchObject({
            op: "delete",
            table: "task_custom_field_values",
        });
    });

    it("set_custom_field names the Role when RLS refuses the value", async () => {
        const fake = scriptedSupabase(
            { custom_field_definitions: [steps], tasks: [bug] },
            {
                writeErrors: {
                    task_custom_field_values: {
                        code: "42501",
                        message:
                            'new row violates row-level security policy for table "task_custom_field_values"',
                    },
                },
            }
        );
        await expect(
            callTool(
                "set_custom_field",
                { field_id: FIELD_STEPS, task_id: TASK_ID, value: "x" },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            new Error("Only Contributor+ can edit Custom fields")
        );
    });

    it("set_custom_field reports a clear RLS filtered out instead of claiming success", async () => {
        // A Viewer's delete matches no row; the value is still there.
        const fake = scriptedSupabase({
            custom_field_definitions: [steps],
            task_custom_field_values: [{ field_id: FIELD_STEPS }],
            "task_custom_field_values:delete": [],
            tasks: [bug],
        });
        await expect(
            callTool(
                "set_custom_field",
                { field_id: FIELD_STEPS, task_id: TASK_ID, value: null },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            new Error("Only Contributor+ can edit Custom fields")
        );
    });

    it("set_custom_field refuses a field that does not apply to the Task's type", async () => {
        const fake = scriptedSupabase({
            custom_field_definitions: [notes],
            tasks: [bug],
        });
        await expect(
            callTool(
                "set_custom_field",
                { field_id: FIELD_NOTES, task_id: TASK_ID, value: "x" },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(/does not apply to bug/);
        expect(fake.writes).toEqual([]);
    });
});

describe("Task activity and watchers (#520)", () => {
    const alex = {
        first_name: null,
        id: USER_A,
        last_name: null,
        username: "alex",
    };

    it("get_task_activity lists who changed what, newest first", async () => {
        const fake = scriptedSupabase({
            activity_log: [
                {
                    action: "updated",
                    created_at: "2026-12-06T09:00:00Z",
                    id: "act-1",
                    metadata: {
                        changes: [
                            { field: "priority", from: "low", to: "high" },
                        ],
                    },
                    user: alex,
                    user_id: USER_A,
                },
            ],
        });
        const result = await callTool(
            "get_task_activity",
            { limit: 20, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf(result)).toEqual({
            activity: [
                {
                    actor: { name: "alex", user_id: USER_A },
                    auto_link_key: null,
                    changes: [
                        { after: "high", before: "low", field: "priority" },
                    ],
                    created_at: "2026-12-06T09:00:00Z",
                    id: "act-1",
                    kind: "updated",
                    source: null,
                },
            ],
        });
        expect(fake.queries[0]?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "task_id", TASK_ID],
                ["order", "created_at", { ascending: false }],
                ["limit", 20],
            ])
        );
    });

    it("get_task_activity tells GitHub-driven rows from system rows", async () => {
        const fake = scriptedSupabase({
            activity_log: [
                {
                    action: "updated",
                    created_at: "2026-12-06T10:00:00Z",
                    id: "act-github",
                    metadata: {
                        auto_link: { key: "WEB-1" },
                        changes: [
                            { field: "status", from: "doing", to: "done" },
                        ],
                        source: "github_webhook",
                    },
                    user: null,
                    user_id: null,
                },
            ],
        });
        const result = await callTool(
            "get_task_activity",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf(result)).toEqual({
            activity: [
                {
                    actor: null,
                    auto_link_key: "WEB-1",
                    changes: [
                        { after: "done", before: "doing", field: "status" },
                    ],
                    created_at: "2026-12-06T10:00:00Z",
                    id: "act-github",
                    kind: "updated",
                    source: "github_webhook",
                },
            ],
        });
    });

    it("get_task returns the Task's watchers", async () => {
        const fake = scriptedSupabase({
            task_watchers: [{ user: alex, user_id: USER_A }],
            tasks: [{ id: TASK_ID, project_id: PROJECT_ID }],
        });
        const result = await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf<{ watchers: unknown }>(result).watchers).toEqual([
            { name: "alex", user_id: USER_A },
        ]);
    });

    it("watch_task watches as the caller by default, or for another member", async () => {
        const fake = scriptedSupabase({
            tasks: [{ id: TASK_ID, project_id: PROJECT_ID }],
        });
        await callTool(
            "watch_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        await callTool(
            "watch_task",
            { task_id: TASK_ID, user_id: USER_A },
            contextWith(fake.supabase)
        );
        expect(fake.writes).toEqual([
            expect.objectContaining({
                op: "upsert",
                // DO NOTHING on an existing Watch: DO UPDATE would hit the
                // self-only UPDATE policy and refuse a Manager's re-add.
                options: {
                    ignoreDuplicates: true,
                    onConflict: "task_id,user_id",
                },
                table: "task_watchers",
                values: {
                    project_id: PROJECT_ID,
                    task_id: TASK_ID,
                    user_id: "user-1",
                },
            }),
            expect.objectContaining({
                values: {
                    project_id: PROJECT_ID,
                    task_id: TASK_ID,
                    user_id: USER_A,
                },
            }),
        ]);
    });

    it("watch_task names the Role when RLS refuses a Watch for someone else", async () => {
        const fake = scriptedSupabase(
            { tasks: [{ id: TASK_ID, project_id: PROJECT_ID }] },
            {
                writeErrors: {
                    task_watchers: {
                        code: "42501",
                        message:
                            'new row violates row-level security policy for table "task_watchers"',
                    },
                },
            }
        );
        await expect(
            callTool(
                "watch_task",
                { task_id: TASK_ID, user_id: USER_A },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            new Error(
                "Only Contributor+ can manage another person's Watch, and only for a Team Owner or Member who can view the Task"
            )
        );
    });

    it("unwatch_task removes the caller's Watch by default", async () => {
        const fake = scriptedSupabase({
            task_watchers: [{ user_id: "user-1" }],
        });
        const result = await callTool(
            "unwatch_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.writes[0]).toMatchObject({
            op: "delete",
            table: "task_watchers",
        });
        expect(fake.writes[0]?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "task_id", TASK_ID],
                ["eq", "user_id", "user-1"],
            ])
        );
        expect(payloadOf(result)).toMatchObject({ watching: false });
    });

    it("unwatch_task reports a refused removal instead of claiming success", async () => {
        // RLS hides the row from DELETE but the Watch is still there.
        const fake = scriptedSupabase({
            task_watchers: [{ user_id: USER_A }],
            "task_watchers:delete": [],
        });
        await expect(
            callTool(
                "unwatch_task",
                { task_id: TASK_ID, user_id: USER_A },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(/Contributor\+/);
    });
});

describe("Task keys as agents pass them (BUG-309)", () => {
    it("get_task finds a Task by its key in any case", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "get_task",
            { task_key: " bug-309 " },
            contextWith(fake.supabase)
        );
        expect(fake.queries[0]?.filters).toContainEqual([
            "eq",
            "task_key",
            "BUG-309",
        ]);
    });

    it("get_task takes a key passed as task_id for the key", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "get_task",
            { task_id: "bug-309" },
            contextWith(fake.supabase)
        );
        expect(fake.queries[0]?.filters).toContainEqual([
            "eq",
            "task_key",
            "BUG-309",
        ]);
        expect(fake.queries[0]?.filters).not.toContainEqual(
            expect.arrayContaining(["eq", "id"])
        );
    });

    it("a key passed as another tool's task_id is refused with the way to its id", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "change_status",
                { column_id: "in_progress", task_id: "BUG-309" },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow('get_task with task_key "BUG-309"');
        expect(fake.rpcs).toEqual([]);
    });
});

/** A Task several Projects have the key of, as get_task's refusal reads it. */
function keyMatch(projectId: string, project: string, title: string) {
    return {
        id: TASK_ID,
        project: { name: project },
        project_id: projectId,
        title,
    };
}

describe("finding the right Task on the first call (BUG-374)", () => {
    const OTHER_PROJECT_ID = "99999999-9999-4999-8999-999999999999";

    it("get_task refuses a key several Projects have, naming each match's Project, project_id and title", async () => {
        const fake = scriptedSupabase({
            tasks: [
                keyMatch(PROJECT_ID, "Web", "Login form"),
                keyMatch(OTHER_PROJECT_ID, "Mobile", "Dark theme"),
            ],
        });
        await expect(
            callTool(
                "get_task",
                { task_key: "web-7" },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            new ToolInputError(
                `WEB-7 exists in several Projects; pass one project_id with task_key: "Login form" in Web (project_id ${PROJECT_ID}); "Dark theme" in Mobile (project_id ${OTHER_PROJECT_ID})`
            )
        );
        expect(fake.queries[1]?.filters).toEqual(
            expect.arrayContaining([
                ["eq", "task_key", "WEB-7"],
                ["is", "archived_at", null],
            ])
        );
    });

    it("get_task with include_archived names archived matches too", async () => {
        const fake = scriptedSupabase({
            tasks: [
                keyMatch(PROJECT_ID, "Web", "Login form"),
                keyMatch(OTHER_PROJECT_ID, "Mobile", "Dark theme"),
            ],
        });
        await expect(
            callTool(
                "get_task",
                { include_archived: true, task_key: "WEB-7" },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("exists in several Projects");
        const filters = fake.queries[1]?.filters;
        expect(filters).toContainEqual(["eq", "task_key", "WEB-7"]);
        expect(filters).not.toContainEqual(["is", "archived_at", null]);
    });

    it("get_task names at most 20 matches and says there are more", async () => {
        const fake = scriptedSupabase({
            tasks: Array.from({ length: 21 }, (_, index) =>
                keyMatch(PROJECT_ID, `Project ${index + 1}`, "Login form")
            ),
        });
        const refusal = await callTool(
            "get_task",
            { task_key: "WEB-7" },
            contextWith(fake.supabase)
        ).catch(String);
        expect(refusal).toContain("in Project 20 (");
        expect(refusal).not.toContain("in Project 21 (");
        expect(refusal).toMatch(/; and more; ask the user which Project$/);
        expect(fake.queries[1]?.filters).toContainEqual(["limit", 21]);
    });

    it.each([
        { column: "epic_id", field: "epic_id" },
        { column: "parent_id", field: "parent_id" },
        { column: "sprint_id", field: "sprint_id" },
        { column: "task_labels.label_id", field: "label_id" },
    ])(
        "list_tasks takes $field alone as its scope",
        async ({ column, field }) => {
            const fake = scriptedSupabase({
                tasks: [{ id: TASK_ID, title: "Login form" }],
            });
            const result = await callTool(
                "list_tasks",
                { [field]: PARENT_ID },
                contextWith(fake.supabase)
            );
            expect(JSON.parse(result.text)).toEqual({
                tasks: [{ id: TASK_ID, title: "Login form" }],
            });
            expect(fake.queries[0]?.filters).toContainEqual([
                "eq",
                column,
                PARENT_ID,
            ]);
        }
    );

    it.each([
        { arguments_: {}, case: "no filter" },
        { arguments_: { q: "login" }, case: "only q" },
        { arguments_: { assignee_id: "me" }, case: "only assignee_id" },
        { arguments_: { backlog: true }, case: "only backlog" },
        { arguments_: { status: "todo" }, case: "only status" },
    ])(
        "list_tasks with $case is refused, naming the user's Projects, and reads no Tasks",
        async ({ arguments_ }) => {
            const fake = scriptedSupabase({
                projects: [
                    { id: OTHER_PROJECT_ID, name: "Mobile" },
                    { id: PROJECT_ID, name: "Web" },
                ],
            });
            await expect(
                callTool("list_tasks", arguments_, contextWith(fake.supabase))
            ).rejects.toThrow(
                new ToolInputError(
                    `list_tasks needs project_id, board_id, epic_id, parent_id, sprint_id or label_id. Your Projects: Mobile (project_id ${OTHER_PROJECT_ID}); Web (project_id ${PROJECT_ID})`
                )
            );
            expect(fake.queries.map((query) => query.table)).toEqual([
                "projects",
            ]);
        }
    );

    it("list_tasks names at most 20 Projects and says there are more", async () => {
        const fake = scriptedSupabase({
            projects: Array.from({ length: 21 }, (_, index) => ({
                id: PROJECT_ID,
                name: `Project ${index + 1}`,
            })),
        });
        const refusal = await callTool(
            "list_tasks",
            {},
            contextWith(fake.supabase)
        ).catch(String);
        expect(refusal).toContain("Project 20 (");
        expect(refusal).not.toContain("Project 21 (");
        expect(refusal).toMatch(/; and more \(list_projects with limit 100\)$/);
        expect(fake.queries[0]?.filters).toContainEqual(["limit", 21]);
    });

    it("list_tasks tells a user without Projects that there are none", async () => {
        const fake = scriptedSupabase({ projects: [] });
        await expect(
            callTool("list_tasks", {}, contextWith(fake.supabase))
        ).rejects.toThrow(/Your Projects: none$/);
    });

    it.each([
        {
            source: "initialize instructions",
            text: async () => {
                const { SERVER_INSTRUCTIONS } = await import("./mcp.ts");
                return SERVER_INSTRUCTIONS;
            },
        },
        { source: "get_task", text: () => toolText("get_task") },
        {
            source: "get_task project_id",
            text: () => toolText("get_task", "project_id"),
        },
    ])(
        "$source says keys repeat across Projects, so project_id goes with task_key",
        async ({ text }) => {
            expect(await text()).toMatch(
                /keys repeat across Projects[^\n]*project_id with task_key/i
            );
        }
    );

    it("list_tasks says which scope it needs and that get_task reads a known key", async () => {
        const text = await toolText("list_tasks");
        expect(text).toMatch(
            /needs project_id, board_id, epic_id, parent_id, sprint_id or label_id/i
        );
        expect(text).toMatch(/known key[^.]*get_task/i);
    });
});

async function changeStatusWith(
    tables: Record<string, unknown[]>,
    scripted?: Parameters<typeof scriptedSupabase>[1]
) {
    const fake = scriptedSupabase(tables, scripted);
    const result = await callTool(
        "change_status",
        { column_id: "todo", task_id: TASK_ID },
        contextWith(fake.supabase)
    );
    return { fake, payload: payloadOf<object>(result) };
}

describe("where a merge moves the Task (TASK-373)", () => {
    // Out of position order: the last column is the one with the highest position.
    const COLUMNS = [
        { id: "done", name: "Done", position: 2 },
        { id: "todo", name: "To Do", position: 0 },
        { id: "qa", name: "QA", position: 1 },
    ].map((column) => ({ ...column, board_id: BOARD_ID, is_done: false }));
    const DEVELOPMENT_BOARD = {
        board_repositories: [{ base_branch: "main" }],
        id: BOARD_ID,
        merge_target_column_id: null as null | string,
        merge_target_mode: "last_column",
    };
    const DONE = { id: "done", name: "Done" };
    const QA = { id: "qa", name: "QA" };

    const CASES = [
        {
            board: DEVELOPMENT_BOARD,
            case: "set to the last column",
            expected: DONE,
        },
        {
            board: {
                ...DEVELOPMENT_BOARD,
                merge_target_column_id: "qa",
                merge_target_mode: "column",
            },
            case: "set to a chosen column",
            expected: QA,
        },
        {
            board: {
                ...DEVELOPMENT_BOARD,
                merge_target_column_id: "gone",
                merge_target_mode: "column",
            },
            case: "set to a column it no longer has",
            expected: null,
        },
        {
            board: { ...DEVELOPMENT_BOARD, merge_target_mode: "none" },
            case: "set to not move",
            expected: null,
        },
        {
            board: { ...DEVELOPMENT_BOARD, board_repositories: [] },
            case: "without a Base branch (not a Development Board)",
            expected: null,
        },
    ];

    it.each(CASES)(
        "list_boards: a Board $case has merge_target_column $expected",
        async ({ board, expected }) => {
            const fake = scriptedSupabase({
                board_columns: COLUMNS,
                boards: [board],
            });
            const { boards } = payloadOf<{ boards: object[] }>(
                await callTool(
                    "list_boards",
                    { project_id: PROJECT_ID },
                    contextWith(fake.supabase)
                )
            );
            expect(boards[0]).toMatchObject({ merge_target_column: expected });
            expect(boards[0]).not.toHaveProperty("merge_target_mode");
            expect(boards[0]).not.toHaveProperty("board_repositories");
        }
    );

    const TASK = {
        board_id: BOARD_ID,
        task_key: "WEB-9",
        task_type: "task",
        title: "Login form",
    };

    it.each(CASES)(
        "change_status: a Task on a Board $case gets merge_target_column $expected",
        async ({ board, expected }) => {
            const { fake, payload } = await changeStatusWith({
                board_columns: COLUMNS,
                boards: [board],
                tasks: [TASK],
            });
            expect(payload).toMatchObject({ merge_target_column: expected });
            const filtersOf = (table: string) =>
                fake.queries.find((query) => query.table === table)?.filters;
            expect(filtersOf("boards")).toContainEqual(["eq", "id", BOARD_ID]);
            expect(filtersOf("board_columns")).toContainEqual([
                "eq",
                "board_id",
                BOARD_ID,
            ]);
        }
    );

    it("change_status: an Epic gets merge_target_column null, whatever its Board is set to", async () => {
        const { payload } = await changeStatusWith({
            board_columns: COLUMNS,
            boards: [DEVELOPMENT_BOARD],
            tasks: [{ ...TASK, task_type: "epic" }],
        });
        expect(payload).toMatchObject({ merge_target_column: null });
    });

    it.each([
        { case: "Task", tables: { boards: [DEVELOPMENT_BOARD], tasks: [] } },
        { case: "Board", tables: { boards: [], tasks: [TASK] } },
        {
            case: "columns",
            scripted: {
                readErrors: {
                    board_columns: { code: "57014", message: "timeout" },
                },
            },
            tables: { boards: [DEVELOPMENT_BOARD], tasks: [TASK] },
        },
    ])(
        "change_status leaves merge_target_column out when the $case cannot be read after the move",
        async ({ scripted, tables }) => {
            const { payload } = await changeStatusWith(tables, scripted);
            expect(payload).toMatchObject({
                column_id: "todo",
                task_id: TASK_ID,
            });
            expect(payload).not.toHaveProperty("merge_target_column");
        }
    );

    it.each(["list_boards", "change_status"])(
        "%s describes merge_target_column and its null",
        async (name) => {
            expect(await toolText(name)).toMatch(
                /merge_target_column[^\n]*null/
            );
        }
    );

    it("change_status says a key only in the PR body needs a closing keyword", async () => {
        expect(await toolText("change_status")).toMatch(
            /key only in the PR body[^.]*Closes KEY/
        );
    });
});

describe("tools without other coverage", () => {
    const LINK_ID = "66666666-6666-4666-8666-666666666666";
    const OTHER_BOARD_ID = "77777777-7777-4777-8777-777777777777";

    it("whoami returns the signed-in user, email and OAuth client", async () => {
        const result = await callTool(
            "whoami",
            {},
            {
                clientId: "client-1",
                supabase: {} as never,
                user: { email: "ada@example.test", id: "user-1" } as never,
            }
        );

        expect(JSON.parse(result.text)).toEqual({
            client_id: "client-1",
            email: "ada@example.test",
            user_id: "user-1",
        });
    });

    it.each([
        { expected: 40, limit: undefined },
        { expected: 7, limit: 7 },
    ])(
        "list_projects with limit $limit asks for $expected projects by name",
        async ({ expected, limit }) => {
            const fake = scriptedSupabase({
                projects: [{ id: PROJECT_ID, name: "Web" }],
            });
            const result = await callTool(
                "list_projects",
                limit === undefined ? {} : { limit },
                contextWith(fake.supabase)
            );

            expect(JSON.parse(result.text)).toEqual({
                projects: [{ id: PROJECT_ID, name: "Web" }],
            });
            expect(fake.queries[0]!.filters).toEqual([
                ["order", "name"],
                ["limit", expected],
            ]);
        }
    );

    it("list_boards groups each board's columns under it, a board without columns gets none", async () => {
        const fake = scriptedSupabase({
            board_columns: [
                {
                    board_id: BOARD_ID,
                    id: "todo",
                    is_done: false,
                    name: "To Do",
                    position: 0,
                },
                {
                    board_id: BOARD_ID,
                    id: "done",
                    is_done: true,
                    name: "Done",
                    position: 1,
                },
            ],
            boards: [
                {
                    board_repositories: [{ base_branch: "main" }],
                    id: BOARD_ID,
                    merge_target_column_id: null,
                    merge_target_mode: "last_column",
                    name: "Dev",
                    position: 0,
                },
                {
                    board_repositories: [],
                    id: OTHER_BOARD_ID,
                    merge_target_column_id: null,
                    merge_target_mode: "last_column",
                    name: "Bugs",
                    position: 1,
                },
            ],
        });
        const result = await callTool(
            "list_boards",
            { project_id: PROJECT_ID },
            contextWith(fake.supabase)
        );

        expect(JSON.parse(result.text)).toEqual({
            boards: [
                {
                    columns: [
                        {
                            id: "todo",
                            is_done: false,
                            name: "To Do",
                            position: 0,
                        },
                        {
                            id: "done",
                            is_done: true,
                            name: "Done",
                            position: 1,
                        },
                    ],
                    id: BOARD_ID,
                    merge_target_column: { id: "done", name: "Done" },
                    name: "Dev",
                    position: 0,
                },
                {
                    columns: [],
                    id: OTHER_BOARD_ID,
                    merge_target_column: null,
                    name: "Bugs",
                    position: 1,
                },
            ],
        });
        expect(fake.queries[0]!.filters).toContainEqual([
            "eq",
            "project_id",
            PROJECT_ID,
        ]);
        expect(fake.queries[1]!.filters).toContainEqual([
            "in",
            "board_id",
            [BOARD_ID, OTHER_BOARD_ID],
        ]);
    });

    it("list_boards of a project without boards does not read columns", async () => {
        const fake = scriptedSupabase({ boards: [] });
        const result = await callTool(
            "list_boards",
            { project_id: PROJECT_ID },
            contextWith(fake.supabase)
        );

        expect(JSON.parse(result.text)).toEqual({ boards: [] });
        expect(fake.queries.map((query) => query.table)).toEqual(["boards"]);
    });

    it("list_boards requires a UUID project_id", async () => {
        await expect(
            callTool(
                "list_boards",
                { project_id: "web" },
                contextWith(scriptedSupabase({}).supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
    });

    const EPICS = [
        { archived_at: null, id: PARENT_ID, title: "Live" },
        {
            archived_at: "2026-12-01T00:00:00Z",
            id: OTHER_PARENT_ID,
            title: "Archived",
        },
    ];

    it.each([
        { expected: ["Live"], include_archived: undefined },
        { expected: ["Live", "Archived"], include_archived: true },
    ])(
        "list_epics with include_archived $include_archived returns $expected",
        async ({ expected, include_archived }) => {
            const fake = scriptedSupabase(
                {},
                { rpcData: { project_epics: EPICS } }
            );
            const result = await callTool(
                "list_epics",
                include_archived === undefined
                    ? { project_id: PROJECT_ID }
                    : { include_archived, project_id: PROJECT_ID },
                contextWith(fake.supabase)
            );

            const { epics } = JSON.parse(result.text) as {
                epics: { title: string }[];
            };
            expect(epics.map((epic) => epic.title)).toEqual(expected);
            expect(fake.rpcs).toEqual([
                { args: { p_project_id: PROJECT_ID }, fn: "project_epics" },
            ]);
        }
    );

    it("unlink_tasks deletes the link through delete_task_link", async () => {
        const fake = scriptedSupabase({});
        const result = await callTool(
            "unlink_tasks",
            { link_id: LINK_ID },
            contextWith(fake.supabase)
        );

        expect(JSON.parse(result.text)).toEqual({
            deleted: true,
            link_id: LINK_ID,
        });
        expect(result).toMatchObject({
            resourceId: LINK_ID,
            resourceType: "task_link",
        });
        expect(fake.rpcs).toEqual([
            { args: { p_link_id: LINK_ID }, fn: "delete_task_link" },
        ]);
    });

    it("unlink_tasks passes on the database refusal", async () => {
        const fake = scriptedSupabase(
            {},
            {
                rpcErrors: {
                    delete_task_link: {
                        code: "42501",
                        message: "Contributor+ can unlink Tasks",
                    },
                },
            }
        );

        await expect(
            callTool(
                "unlink_tasks",
                { link_id: LINK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Contributor+ can unlink Tasks");
    });
});

describe("tool input checked against the tool's schema", () => {
    it.each([
        {
            arguments_: { project_id: PROJECT_ID, status: 5 },
            case: "list_tasks status given as a number",
            message: "status must be a string, not 5",
            tool: "list_tasks",
        },
        {
            arguments_: { limit: "10", project_id: PROJECT_ID },
            case: "list_tasks limit given as a string",
            message: 'limit must be a whole number from 1 to 100, not "10"',
            tool: "list_tasks",
        },
        {
            arguments_: { limit: 500 },
            case: "list_projects limit above 100",
            message: "limit must be a whole number from 1 to 100, not 500",
            tool: "list_projects",
        },
        {
            arguments_: { limit: 0 },
            case: "list_projects limit below 1",
            message: "limit must be a whole number from 1 to 100, not 0",
            tool: "list_projects",
        },
        {
            arguments_: { include_archived: "true", task_key: "BUG-1" },
            case: "get_task include_archived given as a string",
            message: 'include_archived must be true or false, not "true"',
            tool: "get_task",
        },
        {
            arguments_: { priority: "asap", project_id: PROJECT_ID },
            case: "list_tasks priority outside its values",
            message:
                'priority must be one of high, low, medium, urgent, not "asap"',
            tool: "list_tasks",
        },
        {
            arguments_: { priority: "asap", task_id: TASK_ID },
            case: "update_task priority outside its values",
            message:
                'priority must be one of high, low, medium, urgent, or null, not "asap"',
            tool: "update_task",
        },
        {
            arguments_: { label_ids: [5], task_id: TASK_ID },
            case: "update_task label id given as a number",
            message: "label_ids[0] must be a string, not 5",
            tool: "update_task",
        },
        {
            arguments_: { board_id: BOARD_ID, epic_id: null, title: "Hi" },
            case: "create_task epic_id given as null",
            message: "epic_id must be a string, not null",
            tool: "create_task",
        },
        {
            arguments_: { board_id: BOARD_ID, offset: 10_001 },
            case: "list_sprints offset above 10 000",
            message: "offset must be a whole number from 0 to 10000, not 10001",
            tool: "list_sprints",
        },
        {
            arguments_: { offset: 10_001, project_id: PROJECT_ID },
            case: "list_tasks offset above 10 000",
            message: "offset must be a whole number from 0 to 10000, not 10001",
            tool: "list_tasks",
        },
        {
            arguments_: { field_id: FIELD_STEPS, task_id: TASK_ID, value: 7 },
            case: "set_custom_field value given as a number",
            message:
                "value must be a string of at most 8192 characters, or null, not 7",
            tool: "set_custom_field",
        },
        {
            arguments_: { task_ids: [] },
            case: "archive_task with no task_ids",
            message: "task_ids must be an array of 1 to 100 strings, not []",
            tool: "archive_task",
        },
        {
            arguments_: { topic: 5 },
            case: "get_guide topic given as a number",
            message:
                "topic must be one of boards, github, mcp, notifications, pages, roles, sprints, structure, not 5",
            tool: "get_guide",
        },
    ])(
        "refuses $case, naming the field and what it takes, before any query",
        async ({ arguments_, message, tool }) => {
            const fake = scriptedSupabase({});
            await expect(
                callTool(tool, arguments_, contextWith(fake.supabase))
            ).rejects.toThrow(new ToolInputError(message));
            expect(fake.calls).toEqual([]);
        }
    );

    it.each([
        {
            arguments_: {
                board_id: BOARD_ID,
                epic_color: "violet",
                task_type: "epic",
                title: "Hi",
            },
            message: `epic_color must be one of ${EPIC_COLOR_LIST}`,
            tool: "create_task",
        },
        {
            arguments_: { epic_color: "violet", task_id: TASK_ID },
            message: `epic_color must be one of ${EPIC_COLOR_LIST}, or null`,
            tool: "update_task",
        },
    ])(
        "$tool refuses an epic_color outside the colours, naming them, before any query",
        async ({ arguments_, message, tool }) => {
            const fake = scriptedSupabase({});
            await expect(
                callTool(tool, arguments_, contextWith(fake.supabase))
            ).rejects.toThrow(new ToolInputError(message));
            expect(fake.calls).toEqual([]);
        }
    );

    it.each([
        {
            field: "epic_color",
            message: `epic_color must be one of ${EPIC_COLOR_LIST}, or null`,
        },
        {
            field: "parent_id",
            message:
                "parent_id must not be empty; null turns a Subtask back into a root task",
        },
        {
            field: "sprint_id",
            message:
                "sprint_id must not be empty; null moves the Task to the Backlog",
        },
    ])(
        'update_task refuses $field given as "", before any query',
        async ({ field, message }) => {
            const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
            await expect(
                callTool(
                    "update_task",
                    { [field]: "", task_id: TASK_ID },
                    contextWith(fake.supabase)
                )
            ).rejects.toThrow(new ToolInputError(message));
            expect(fake.calls).toEqual([]);
        }
    );

    it("update_task epic_color null clears the Epic's colour", async () => {
        const fake = scriptedSupabase({ tasks: [{ id: TASK_ID }] });
        await callTool(
            "update_task",
            { epic_color: null, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(fake.rpcs[0]).toMatchObject({
            args: { p_patch: { epic_color: null } },
            fn: "update_task_details",
        });
    });

    it("refuses list_boards without project_id as required, before any query", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool("list_boards", {}, contextWith(fake.supabase))
        ).rejects.toThrow(new ToolInputError("project_id is required"));
        expect(fake.calls).toEqual([]);
    });

    it.each([
        {
            arguments_: { project_id: PROJECT_ID, sort: "name" },
            message:
                "list_boards does not take sort; its fields are project_id",
            tool: "list_boards",
        },
        {
            arguments_: { verbose: true },
            message: "whoami takes no fields, not verbose",
            tool: "whoami",
        },
        {
            arguments_: { board_id: BOARD_ID, project_id: PROJECT_ID, q: "x" },
            message:
                "list_labels does not take board_id, q; its fields are project_id",
            tool: "list_labels",
        },
    ])(
        "refuses a field $tool does not take, naming the fields it does",
        async ({ arguments_, message, tool }) => {
            const fake = scriptedSupabase({});
            await expect(
                callTool(tool, arguments_, contextWith(fake.supabase))
            ).rejects.toThrow(new ToolInputError(message));
            expect(fake.calls).toEqual([]);
        }
    );

    it("names every wrong field of one call", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "list_tasks",
                { limit: "10", project_id: PROJECT_ID, status: 5 },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow(
            new ToolInputError(
                'limit must be a whole number from 1 to 100, not "10"; status must be a string, not 5'
            )
        );
    });

    it.each([
        { arguments_: ["x"], case: "an array" },
        { arguments_: "x", case: "a string" },
    ])("refuses arguments given as $case", async ({ arguments_ }) => {
        await expect(
            callTool("whoami", arguments_, contextWith({} as never))
        ).rejects.toThrow(new ToolInputError("arguments must be an object"));
    });

    it("reads a call without arguments as one with no fields", async () => {
        const result = await callTool(
            "whoami",
            undefined,
            contextWith({} as never)
        );
        expect(JSON.parse(result.text)).toMatchObject({ user_id: "user-1" });
    });

    it.each(toolListPayload().tools)(
        "lists $name with an object input schema that refuses other fields",
        ({ inputSchema }) => {
            expect(inputSchema).toMatchObject({
                additionalProperties: false,
                type: "object",
            });
            expect(inputSchema).not.toHaveProperty("$schema");
        }
    );

    it.each(["list_sprints", "list_tasks"])(
        "lists %s offset as a whole number from 0 to 10000",
        (name) => {
            const tool = toolListPayload().tools.find(
                (item) => item.name === name
            )!;
            const properties = tool.inputSchema.properties as Record<
                string,
                unknown
            >;
            expect(properties.offset).toEqual({
                maximum: 10_000,
                minimum: 0,
                type: "integer",
            });
        }
    );

    it.each([
        {
            expected: {
                enum: ["high", "low", "medium", "urgent", null],
                type: ["string", "null"],
            },
            field: "priority",
        },
        {
            expected: {
                description: "Fibonacci story points (Manager+); null clears",
                enum: [1, 2, 3, 5, 8, 13, 21, null],
                type: ["integer", "null"],
            },
            field: "estimate",
        },
    ])(
        "lists update_task $field as one type list with null among its values",
        ({ expected, field }) => {
            const tool = toolListPayload().tools.find(
                (item) => item.name === "update_task"
            )!;
            const properties = tool.inputSchema.properties as Record<
                string,
                unknown
            >;
            expect(properties[field]).toEqual(expected);
        }
    );
});
