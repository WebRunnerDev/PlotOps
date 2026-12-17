import type { Json } from "../../../src/shared/api/database.types.ts";
import type { McpUser } from "./auth.ts";
import type { UserSupabase } from "./supabase.ts";

import { taskGitNaming } from "./git-naming.ts";
import {
    clampLimit,
    clampOffset,
    MAX_COMMENT_LENGTH,
    MAX_CUSTOM_FIELD_VALUE_LENGTH,
    MAX_DESCRIPTION_LENGTH,
    MAX_LIST_LIMIT,
    MAX_SEARCH_LENGTH,
    MAX_TITLE_LENGTH,
} from "./limits.ts";

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A Task key: type prefix and project sequence, e.g. BUG-12 (DB writes it upper case). */
const TASK_KEY_PATTERN = /^[a-z]+-\d+$/i;

const TASK_TYPES = new Set(["bug", "epic", "story", "task"]);
const PRIORITIES = new Set(["high", "low", "medium", "urgent"]);
/** Fibonacci story points (ADR 0020); the DB check refuses anything else. */
const ESTIMATES = new Set([1, 2, 3, 5, 8, 13, 21]);
/** Label preset colours, as Project Settings offers them. */
const LABEL_COLORS = new Set([
    "amber",
    "blue",
    "cyan",
    "gray",
    "green",
    "orange",
    "pink",
    "purple",
    "red",
]);
const EPIC_COLORS = new Set([
    "blue",
    "gray",
    "green",
    "orange",
    "pink",
    "purple",
    "red",
    "teal",
    "yellow",
]);

// One literal string, not a joined array: supabase-js parses a literal select
// against the schema, so a renamed column fails typecheck.
const TASK_LIST_SELECT =
    "id, task_key, title, status, priority, task_type, board_id, project_id, assignee_id, author_id, parent_id, epic_id, deadline, estimate, archived_at, created_at";

/**
 * Git data lives in `task_git_links` (any number of branches / PRs per Task
 * per Repository, ADR 0036), embedded as `git_links` with the Repository it
 * belongs to.
 */
const TASK_GIT_LINKS_SELECT =
    "git_links:task_git_links(id, repository_id, branch_name, pr_number, pr_state, pr_url, created_at, repository:project_repositories(github_full_name, github_html_url))";

/** `sprint` (null = Backlog) names where the Task is, e.g. after create_task. */
const TASK_SPRINT_SELECT = "sprint:sprints(id, name, state)";

export const TASK_DETAIL_SELECT = `${TASK_LIST_SELECT}, description, epic_color, sprint_id, ${TASK_SPRINT_SELECT}, ${TASK_GIT_LINKS_SELECT}`;

const COMMENT_SELECT =
    "id, task_id, parent_id, body, author_id, created_at, updated_at";

const TASK_REF_SELECT = "id, task_key, title, task_type, status, archived_at";

const LABEL_SELECT = "id, name, color, custom_color";

const CUSTOM_FIELD_SELECT = "id, name, applies_to, position";

/** RLS on `task_watchers` (ADR 0029), in Role terms. */
const WATCH_REFUSED =
    "Only Contributor+ can manage another person's Watch, and only for a Team Owner or Member who can view the Task";

/** Archive refusals (`archive_tasks`, the archive guard), in Role terms. */
const ARCHIVE_REFUSED = "Only Manager+ can archive Tasks";
const RESTORE_REFUSED = "Only Manager+ can restore Tasks";

/** RLS on `task_custom_field_values` (`can_edit_tasks`), in Role terms. */
const CUSTOM_FIELD_REFUSED = "Only Contributor+ can edit Custom fields";

/** `archive_tasks` takes at most 100 Tasks per call. */
const MAX_ARCHIVE_BATCH = 100;

const COMMENT_NOT_YOURS =
    "Comment not found or not yours: only your own comments can be edited or deleted";

const LINK_KINDS = new Set(["blocks", "relates_to"]);

/**
 * Task descriptions and comments are edited in a Notion-like TipTap editor
 * that stores HTML. Markdown is shown verbatim (`## Title`, `**bold**`), so
 * agents must send HTML. Shared by tool schemas and server instructions.
 */
export const RICH_TEXT_FORMAT_HINT = [
    "HTML for the Notion-like rich text editor (TipTap) — NOT Markdown; Markdown is rendered as literal text.",
    "Use <p>, <h1>-<h3>, <strong>, <em>, <u>, <s>, <mark>, <code>, <a href>, <blockquote>, <hr>,",
    '<ul>/<ol>/<li>, checklists <ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>…</p></li></ul>,',
    '<pre><code class="language-ts">…</code></pre>, <table><tr><th>/<td>.',
    'Mention a member (from list_members): <span data-type="mention" data-id="USER_ID" data-label="Name">@Name</span>.',
    'Reference a task: <span data-type="taskMention" data-id="TASK_ID" data-label="KEY-1">#KEY-1</span>.',
    "Do not encode parent/subtask, epic or blocks/relates links as text — use the parent_id / epic_id fields and link_tasks.",
].join(" ");

const MARKDOWN_LINE_PATTERN = /^(?:#{1,6}\s|\s*[-*+]\s|\s*\d+\.\s|>\s|```)/m;
const MARKDOWN_INLINE_PATTERN = /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\//;

export type ToolContext = {
    clientId: null | string;
    supabase: UserSupabase;
    user: McpUser;
};

export type ToolDefinition = {
    description: string;
    handler: (
        arguments_: Record<string, unknown>,
        context: ToolContext
    ) => Promise<ToolResult>;
    inputSchema: Record<string, unknown>;
    name: string;
    readOnly: boolean;
};

export type ToolResult = {
    isError?: boolean;
    resourceId?: null | string;
    resourceType?: null | string;
    text: string;
};

type TaskRef = {
    archived_at: null | string;
    id: string;
    status: string;
    task_key: string;
    task_type: string;
    title: string;
};

type TaskRelationSource = {
    epic_id: null | string;
    id: string;
    parent_id: null | string;
    task_type: string;
};

export class ToolInputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ToolInputError";
    }
}

function asRecord(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return {};
    }
    return value as Record<string, unknown>;
}

/**
 * Rejects text that is Markdown rather than HTML. Plain prose is fine (the
 * editor wraps lines in paragraphs); HTML input is never inspected.
 */
function assertRichText(value: string, field: string): void {
    if (/<\/?[a-z][\s\S]*>/i.test(value)) return;
    if (
        MARKDOWN_LINE_PATTERN.test(value) ||
        MARKDOWN_INLINE_PATTERN.test(value)
    ) {
        throw new ToolInputError(
            `${field} looks like Markdown. Send ${RICH_TEXT_FORMAT_HINT}`
        );
    }
}

async function createTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const boardId = requireUuid(arguments_.board_id, "board_id");
    const title = requireString(arguments_.title, "title");
    if (title.length > MAX_TITLE_LENGTH) {
        throw new ToolInputError(
            `title must be at most ${MAX_TITLE_LENGTH} characters`
        );
    }

    const options: Record<string, Json> = {};
    const projectId = optionalUuid(arguments_.project_id, "project_id");
    if (projectId) options.project_id = projectId;

    const status = optionalString(arguments_.status)?.trim();
    if (status) options.status = status;

    const taskType = optionalString(arguments_.task_type)?.trim();
    if (taskType) {
        if (!TASK_TYPES.has(taskType)) {
            throw new ToolInputError("task_type is invalid");
        }
        options.task_type = taskType;
    }

    if (arguments_.priority !== undefined) {
        if (arguments_.priority === null) {
            options.priority = null;
        } else {
            const priority = requireString(arguments_.priority, "priority");
            if (!PRIORITIES.has(priority)) {
                throw new ToolInputError("priority is invalid");
            }
            options.priority = priority;
        }
    }

    if (arguments_.assignee_id !== undefined) {
        options.assignee_id =
            arguments_.assignee_id === null
                ? null
                : requireUuid(arguments_.assignee_id, "assignee_id");
    }

    const wantsActiveSprint = arguments_.sprint_id === ACTIVE_SPRINT;
    const sprintId = wantsActiveSprint
        ? undefined
        : optionalUuid(arguments_.sprint_id, "sprint_id");
    if (sprintId) options.sprint_id = sprintId;

    const epicId = optionalUuid(arguments_.epic_id, "epic_id");
    if (epicId) options.epic_id = epicId;

    const epicColor = optionalString(arguments_.epic_color)?.trim();
    if (epicColor) {
        if (!EPIC_COLORS.has(epicColor)) {
            throw new ToolInputError("epic_color is invalid");
        }
        options.epic_color = epicColor;
    }

    const description = optionalString(arguments_.description);
    if (description != undefined) {
        if (description.length > MAX_DESCRIPTION_LENGTH) {
            throw new ToolInputError("description is too long");
        }
        assertRichText(description, "description");
        options.description = description;
    }

    const parentId = optionalUuid(arguments_.parent_id, "parent_id");
    if (parentId && (epicId || taskType === "epic")) {
        throw new ToolInputError(
            "A Subtask cannot be an Epic or carry epic_id; it belongs to its Parent Task's Epic"
        );
    }
    // create_task links the Subtask in the same transaction (#442 DB-5).
    if (parentId) options.parent_id = parentId;

    // Applied inside create_task (#517): a refused value creates nothing.
    if (arguments_.label_ids !== undefined) {
        options.label_ids = labelIdsOf(arguments_.label_ids);
    }
    if (arguments_.deadline != undefined) {
        options.deadline = deadlineOf(arguments_.deadline);
    }
    if (arguments_.estimate != undefined) {
        options.estimate = estimateOf(arguments_.estimate);
    }

    // Last, after every local check: the only read before the RPC.
    if (wantsActiveSprint) {
        options.sprint_id = await activeSprintIdOf(boardId, context);
    }

    const id = await rpcResult(
        context.supabase.rpc("create_task", {
            p_board_id: boardId,
            p_options: options,
            p_title: title,
        })
    );
    const resourceId = typeof id === "string" ? id : null;

    const { data: task, error } = await context.supabase
        .from("tasks")
        .select(TASK_DETAIL_SELECT)
        .eq("id", id)
        .single();
    if (error) throw new Error(error.message);

    return {
        resourceId,
        resourceType: "task",
        text: jsonText({ git: gitNamingOf(task), task }),
    };
}

/** `git` naming for a task row, or null when the row has no task_key. */
function gitNamingOf(task: unknown) {
    const row = task as null | {
        task_key?: unknown;
        task_type?: null | string;
        title?: null | string;
    };
    if (typeof row?.task_key !== "string" || !row.task_key) return null;
    return taskGitNaming({
        task_key: row.task_key,
        task_type: row.task_type,
        title: row.title,
    });
}

const GIT_NAMING_DESCRIPTION =
    "Returns `git`: the branch, commit and PR title naming for this task. Use it when you branch, commit or open a PR for the task — PlotOps auto-links them by the task key.";

async function createLabel(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const name = requireString(arguments_.name, "name");
    const color = requireString(arguments_.color, "color");
    if (!LABEL_COLORS.has(color)) {
        throw new ToolInputError(
            `color must be one of ${[...LABEL_COLORS].join(", ")}`
        );
    }
    const { data: label, error } = await context.supabase
        .from("labels")
        .insert({ color, name, project_id: projectId })
        .select(LABEL_SELECT)
        .single();
    if (error) refusedAs(error, "Only Manager+ can create Labels");
    return {
        resourceId: label?.id ?? null,
        resourceType: "label",
        text: jsonText({ label }),
    };
}

/** A Project's Custom field definitions in order, system rows left out. */
function customFieldDefinitions(projectId: string, context: ToolContext) {
    return context.supabase
        .from("custom_field_definitions")
        .select(CUSTOM_FIELD_SELECT)
        .eq("project_id", projectId)
        .is("system_key", null)
        .order("position");
}

/**
 * A Deadline as a real calendar date `YYYY-MM-DD`. Postgres `::date` would
 * also read 'tomorrow', 'epoch', '05/12/2026' (MDY) or '20261231'.
 */
function deadlineOf(value: unknown): string {
    const text = typeof value === "string" ? value.trim() : "";
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    const date = match ? new Date(`${text}T00:00:00Z`) : undefined;
    if (
        !match ||
        !date ||
        Number.isNaN(date.getTime()) ||
        date.getUTCFullYear() !== Number(match[1]) ||
        date.getUTCMonth() + 1 !== Number(match[2]) ||
        date.getUTCDate() !== Number(match[3])
    ) {
        throw new ToolInputError("deadline must be YYYY-MM-DD");
    }
    return text;
}

function escapeIlike(value: string): string {
    return value
        .replaceAll("\\", "\\\\")
        .replaceAll("%", String.raw`\%`)
        .replaceAll("_", String.raw`\_`);
}

/** Fibonacci estimate, or a ToolInputError naming the allowed points. */
function estimateOf(value: unknown): number {
    if (typeof value !== "number" || !ESTIMATES.has(value)) {
        throw new ToolInputError(
            `estimate must be one of ${[...ESTIMATES].join(", ")}`
        );
    }
    return value;
}

async function getTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    // Agents pass the key as the person typed it ("bug-12"), often as
    // task_id: both are read as the key, which is always upper case.
    const idAsKey = taskKeyOf(arguments_.task_id);
    const taskId = idAsKey
        ? undefined
        : optionalUuid(arguments_.task_id, "task_id");
    const taskKey = (
        optionalString(arguments_.task_key)?.trim() || idAsKey
    )?.toUpperCase();
    const projectId = optionalUuid(arguments_.project_id, "project_id");

    if (!taskId && !taskKey) {
        throw new ToolInputError("task_id or task_key is required");
    }

    const includeArchived = arguments_.include_archived === true;

    let request = context.supabase.from("tasks").select(TASK_DETAIL_SELECT);
    if (taskId) request = request.eq("id", taskId);
    if (taskKey) request = request.eq("task_key", taskKey);
    if (projectId) request = request.eq("project_id", projectId);
    if (!includeArchived) request = request.is("archived_at", null);

    const { data: rows, error } = await request.limit(2);
    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) {
        throw new Error(
            includeArchived
                ? "Task not found"
                : "Task not found (archived Tasks need include_archived: true)"
        );
    }
    if (rows.length > 1) {
        throw new ToolInputError(
            "Multiple tasks match that key; pass project_id or task_id"
        );
    }
    const task = rows[0]!;

    const { data: comments, error: commentsError } = await context.supabase
        .from("task_comments")
        .select(COMMENT_SELECT)
        .eq("task_id", task.id)
        .order("created_at", { ascending: true });
    if (commentsError) throw new Error(commentsError.message);

    const { data: labels, error: labelsError } = await context.supabase
        .from("task_labels")
        .select("label_id, labels(id, name, color)")
        .eq("task_id", task.id);
    if (labelsError) throw new Error(labelsError.message);

    const [relations, customFields, watchers] = await Promise.all([
        loadRelations(task, context),
        loadCustomFieldValues(task, context),
        loadWatchers(task.id, context),
    ]);

    return {
        resourceId: task.id,
        resourceType: "task",
        text: jsonText({
            comments: comments ?? [],
            custom_fields: customFields,
            git: gitNamingOf(task),
            labels: labels ?? [],
            ...relations,
            task,
            watchers,
        }),
    };
}

function jsonText(value: unknown): string {
    return JSON.stringify(value, null, 2);
}

function labelIdsOf(value: unknown): string[] {
    if (!Array.isArray(value)) {
        throw new ToolInputError("label_ids must be an array of UUIDs");
    }
    return value.map((id) => requireUuid(id, "label_ids[]"));
}

async function listBoards(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const { data: boards, error: boardsError } = await context.supabase
        .from("boards")
        .select("id, name, position, project_id, is_development")
        .eq("project_id", projectId)
        .order("position");
    if (boardsError) throw new Error(boardsError.message);

    const boardIds = (boards ?? []).map((board: { id: string }) => board.id);
    if (boardIds.length === 0) {
        return { text: jsonText({ boards: [] }) };
    }

    const { data: columns, error: columnsError } = await context.supabase
        .from("board_columns")
        .select("id, name, position, is_done, board_id")
        .in("board_id", boardIds)
        .order("position");
    if (columnsError) throw new Error(columnsError.message);

    const columnsByBoard = new Map<string, unknown[]>();
    for (const column of columns ?? []) {
        const list = columnsByBoard.get(column.board_id) ?? [];
        list.push({
            id: column.id,
            is_done: column.is_done,
            name: column.name,
            position: column.position,
        });
        columnsByBoard.set(column.board_id, list);
    }

    return {
        text: jsonText({
            boards: (boards ?? []).map((board: { id: string }) => ({
                ...board,
                columns: columnsByBoard.get(board.id) ?? [],
            })),
        }),
    };
}

async function listLabels(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const { data, error } = await context.supabase
        .from("labels")
        .select(LABEL_SELECT)
        .eq("project_id", projectId)
        .order("name");
    if (error) throw new Error(error.message);
    return { text: jsonText({ labels: data ?? [] }) };
}

async function listProjects(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const limit = clampLimit(
        typeof arguments_.limit === "number" ? arguments_.limit : undefined
    );
    const { data, error } = await context.supabase
        .from("projects")
        .select("id, name, slug, team_id")
        .order("name")
        .limit(limit);
    if (error) throw new Error(error.message);
    return { text: jsonText({ projects: data ?? [] }) };
}

/** `sprint_id` value that names the Board's one Active Sprint. */
const ACTIVE_SPRINT = "active";

/**
 * The id of the Board's Active Sprint. A Board may run several at once
 * (ADR 0030), so none or several is refused with the ids to choose from:
 * with none, the Board's Draft Sprints, else the Backlog.
 */
async function activeSprintIdOf(
    boardId: string,
    context: ToolContext
): Promise<string> {
    const { data, error } = await context.supabase
        .from("sprints")
        .select("id, name, state")
        .eq("board_id", boardId)
        .in("state", ["active", "draft"])
        .order("created_at");
    if (error) throw new Error(error.message);
    const active = data.filter((sprint) => sprint.state === "active");
    const [only, ...others] = active;
    if (!only) {
        if (data.length === 0) {
            throw new ToolInputError(
                "The Board has no open Sprint: put the Task in the Backlog"
            );
        }
        throw new ToolInputError(
            `The Board has no Active Sprint; pass a Draft Sprint's id as sprint_id, or put the Task in the Backlog: ${sprintChoicesOf(data)}`
        );
    }
    if (others.length > 0) {
        throw new ToolInputError(
            `The Board has ${active.length} Active Sprints; pass one id as sprint_id: ${sprintChoicesOf(active)}`
        );
    }
    return only.id;
}

async function boardIdOfTask(
    taskId: string,
    context: ToolContext
): Promise<string> {
    const { data, error } = await context.supabase
        .from("tasks")
        .select("board_id")
        .eq("id", taskId)
        .limit(1);
    if (error) throw new Error(error.message);
    const task = data[0];
    if (!task) throw new Error("Task not found");
    return task.board_id;
}

/** Read-only: creating, starting and closing Sprints stays in the app. */
async function listSprints(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const boardId = requireUuid(arguments_.board_id, "board_id");
    const offset = clampOffset(
        typeof arguments_.offset === "number" ? arguments_.offset : undefined
    );
    const { data, error } = await context.supabase
        .from("sprints")
        .select("id, name, state, starts_on, ends_on")
        .eq("board_id", boardId)
        .order("created_at", { ascending: false })
        .range(offset, offset + MAX_LIST_LIMIT - 1);
    if (error) throw new Error(error.message);
    return { text: jsonText({ sprints: data ?? [] }) };
}

async function listTasks(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = optionalUuid(arguments_.project_id, "project_id");
    const boardId = optionalUuid(arguments_.board_id, "board_id");
    const status = optionalString(arguments_.status)?.trim();
    const assignee = optionalString(arguments_.assignee_id)?.trim();
    const query = optionalString(arguments_.q)?.trim();
    const includeArchived = arguments_.include_archived === true;
    const limit = clampLimit(
        typeof arguments_.limit === "number" ? arguments_.limit : undefined
    );
    const offset = clampOffset(
        typeof arguments_.offset === "number" ? arguments_.offset : undefined
    );

    if (!projectId && !boardId) {
        throw new ToolInputError("project_id or board_id is required");
    }
    if (query && query.length > MAX_SEARCH_LENGTH) {
        throw new ToolInputError(
            `q must be at most ${MAX_SEARCH_LENGTH} characters`
        );
    }

    const sprintId = optionalUuid(arguments_.sprint_id, "sprint_id");
    const backlog = arguments_.backlog === true;
    if (sprintId && backlog) {
        throw new ToolInputError("Pass sprint_id or backlog, not both");
    }
    const labelId = optionalUuid(arguments_.label_id, "label_id");
    const taskType = optionalString(arguments_.task_type)?.trim();
    if (taskType && !TASK_TYPES.has(taskType)) {
        throw new ToolInputError("task_type is invalid");
    }
    const priority = optionalString(arguments_.priority)?.trim();
    if (priority && !PRIORITIES.has(priority)) {
        throw new ToolInputError("priority is invalid");
    }

    // The inner join keeps only Tasks carrying the Label; the select keeps
    // the list row type, the joined column is dropped from the result.
    const select = (
        labelId
            ? `${TASK_LIST_SELECT}, task_labels!inner(label_id)`
            : TASK_LIST_SELECT
    ) as typeof TASK_LIST_SELECT;

    let request = context.supabase
        .from("tasks")
        .select(select)
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

    if (projectId) request = request.eq("project_id", projectId);
    if (boardId) request = request.eq("board_id", boardId);
    if (status) request = request.eq("status", status);
    if (!includeArchived) request = request.is("archived_at", null);

    const parentId = optionalUuid(arguments_.parent_id, "parent_id");
    if (parentId) request = request.eq("parent_id", parentId);
    const epicId = optionalUuid(arguments_.epic_id, "epic_id");
    if (epicId) request = request.eq("epic_id", epicId);
    if (sprintId) request = request.eq("sprint_id", sprintId);
    // Backlog = not in any Sprint; Epics never join Sprints nor show there.
    if (backlog) {
        request = request.is("sprint_id", null).neq("task_type", "epic");
    }
    if (labelId) request = request.eq("task_labels.label_id", labelId);
    if (taskType) {
        request = request.eq(
            "task_type",
            taskType as "bug" | "epic" | "story" | "task"
        );
    }
    if (priority) request = request.eq("priority", priority);

    if (assignee === "me") {
        request = request.eq("assignee_id", context.user.id);
    } else if (assignee === "unassigned") {
        request = request.is("assignee_id", null);
    } else if (assignee) {
        request = request.eq(
            "assignee_id",
            requireUuid(assignee, "assignee_id")
        );
    }

    if (query) {
        const escaped = escapeIlike(query);
        request = request.or(
            `title.ilike.%${escaped}%,task_key.ilike.%${escaped}%`
        );
    }

    const { data, error } = await request;
    if (error) throw new Error(error.message);
    const tasks = (data ?? []).map((row) => {
        const task: typeof row & { task_labels?: unknown } = { ...row };
        delete task.task_labels;
        return task;
    });
    return { text: jsonText({ tasks }) };
}

/**
 * Custom fields the Task drawer shows for this Task: the Project's
 * definitions whose `applies_to` holds the Task's type, with their values.
 */
async function loadCustomFieldValues(
    task: { id: string; project_id: string; task_type: string },
    context: ToolContext
) {
    const [definitions, values] = await Promise.all([
        customFieldDefinitions(task.project_id, context),
        context.supabase
            .from("task_custom_field_values")
            .select("field_id, value")
            .eq("task_id", task.id),
    ]);
    if (definitions.error) throw new Error(definitions.error.message);
    if (values.error) throw new Error(values.error.message);
    const valueByField = new Map(
        (values.data ?? []).map((row) => [row.field_id, row.value])
    );
    return (definitions.data ?? [])
        .filter((field) =>
            (field.applies_to as string[]).includes(task.task_type)
        )
        .map((field) => ({
            field_id: field.id,
            name: field.name,
            value: valueByField.get(field.id) ?? null,
        }));
}

/**
 * Structured relations as the task drawer shows them: Parent Task, Subtasks,
 * Epic (or Epic members when the task is an Epic) and Task Links. A `blocks`
 * link reads "blocks" from the source and "blocked_by" from the target.
 */
async function loadRelations(task: TaskRelationSource, context: ToolContext) {
    const refById = async (id: null | string): Promise<null | TaskRef> => {
        if (!id) return null;
        const { data, error } = await context.supabase
            .from("tasks")
            .select(TASK_REF_SELECT)
            .eq("id", id)
            .limit(1);
        if (error) throw new Error(error.message);
        return data?.[0] ?? null;
    };

    const childrenBy = async (column: "epic_id" | "parent_id") => {
        const { data, error } = await context.supabase
            .from("tasks")
            .select(TASK_REF_SELECT)
            .eq(column, task.id)
            .order("created_at", { ascending: true })
            .limit(MAX_LIST_LIMIT);
        if (error) throw new Error(error.message);
        return data ?? [];
    };

    const isEpic = task.task_type === "epic";
    const [parent, epic, subtasks, epicTasks, linkRows] = await Promise.all([
        refById(task.parent_id),
        refById(task.epic_id),
        childrenBy("parent_id"),
        isEpic ? childrenBy("epic_id") : Promise.resolve(),
        context.supabase
            .from("task_links")
            .select(
                `id, kind, source_task_id, target_task_id, source:tasks!task_links_source_task_id_fkey(${TASK_REF_SELECT}), target:tasks!task_links_target_task_id_fkey(${TASK_REF_SELECT})`
            )
            .or(`source_task_id.eq.${task.id},target_task_id.eq.${task.id}`)
            .then(({ data, error }) => {
                if (error) throw new Error(error.message);
                return data ?? [];
            }),
    ]);

    const links = linkRows.map((link) => {
        const outgoing = link.source_task_id === task.id;
        let relation = "relates_to";
        if (link.kind === "blocks")
            relation = outgoing ? "blocks" : "blocked_by";
        return {
            kind: link.kind,
            link_id: link.id,
            relation,
            task: outgoing ? link.target : link.source,
        };
    });

    return {
        epic,
        ...(epicTasks ? { epic_tasks: epicTasks } : {}),
        links,
        parent,
        subtasks,
    };
}

/** Watchers with their Display name, as the drawer lists them. */
async function loadWatchers(taskId: string, context: ToolContext) {
    const { data, error } = await context.supabase
        .from("task_watchers")
        .select(
            "user_id, user:profiles!task_watchers_user_id_fkey(id, username, first_name, last_name)"
        )
        .eq("task_id", taskId);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
        name: displayName(firstOf(row.user)),
        user_id: row.user_id,
    }));
}

function optionalString(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}

function optionalUuid(value: unknown, field: string): string | undefined {
    if (value == undefined || value === "") return undefined;
    if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
        const key = field.endsWith("task_id") ? taskKeyOf(value) : undefined;
        throw new ToolInputError(
            key
                ? `${field} must be the Task's UUID, not its key: get_task with task_key "${key.toUpperCase()}" returns it as task.id`
                : `${field} must be a UUID`
        );
    }
    return value;
}

/**
 * Throws a write error; an RLS / privilege refusal (42501) is reworded in
 * Role terms, since Postgres names only the policy's table.
 */
function refusedAs(
    error: { code?: string; message: string },
    roleMessage: string
): never {
    throw new Error(error.code === "42501" ? roleMessage : error.message);
}

function requireString(value: unknown, field: string): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new ToolInputError(`${field} is required`);
    }
    return value.trim();
}

function requireUuid(value: unknown, field: string): string {
    const uuid = optionalUuid(value, field);
    if (!uuid) throw new ToolInputError(`${field} is required`);
    return uuid;
}

/** Unwraps an RPC response: throws its error, otherwise returns its data. */
async function rpcResult<T>(
    promise: PromiseLike<{ data: null | T; error: null | { message: string } }>
): Promise<T> {
    const { data, error } = await promise;
    if (error) throw new Error(error.message);
    // supabase-js returns `data: null` only alongside an error.
    return data as T;
}

/** Sprints as `id (name)` for a refusal that lists the ids to choose from. */
function sprintChoicesOf(sprints: { id: string; name: string }[]): string {
    return sprints.map((sprint) => `${sprint.id} (${sprint.name})`).join(", ");
}

/** The value, trimmed, when it reads as a Task key such as BUG-12 (any case). */
function taskKeyOf(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return TASK_KEY_PATTERN.test(trimmed) ? trimmed : undefined;
}

async function whoami(
    _arguments: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    return {
        text: jsonText({
            client_id: context.clientId,
            email: context.user.email ?? null,
            user_id: context.user.id,
        }),
    };
}

const UPDATE_TASK_FIELDS = new Set([
    "assignee_id",
    "deadline",
    "description",
    "epic_color",
    "epic_id",
    "estimate",
    "priority",
    "task_type",
    "title",
]);

type MemberProfile = {
    first_name: null | string;
    id: string;
    last_name: null | string;
    username: null | string;
};

async function addComment(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const body = requireString(arguments_.body, "body");
    if (body.length > MAX_COMMENT_LENGTH) {
        throw new ToolInputError("body is too long");
    }
    assertRichText(body, "body");
    const parentId = optionalUuid(arguments_.parent_id, "parent_id");
    const id = await rpcResult(
        context.supabase.rpc("add_task_comment", {
            p_body: body,
            p_parent_id: parentId,
            p_task_id: taskId,
        })
    );
    return {
        resourceId: typeof id === "string" ? id : null,
        resourceType: "comment",
        text: jsonText({
            comment_id: id,
            parent_id: parentId,
            task_id: taskId,
        }),
    };
}

/** Soft-archive via `archive_tasks`: activity and Sprint removal server-side. */
async function archiveTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const raw = arguments_.task_ids;
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new ToolInputError("task_ids must be a non-empty array of UUIDs");
    }
    const taskIds = [
        ...new Set(raw.map((id) => requireUuid(id, "task_ids[]"))),
    ];
    if (taskIds.length > MAX_ARCHIVE_BATCH) {
        throw new ToolInputError(
            `task_ids holds at most ${MAX_ARCHIVE_BATCH} Tasks`
        );
    }
    const { data: count, error } = await context.supabase.rpc("archive_tasks", {
        p_task_ids: taskIds,
    });
    if (error) refusedAs(error, ARCHIVE_REFUSED);
    return {
        resourceId: taskIds[0] ?? null,
        resourceType: "task",
        text: jsonText({
            archived_count: typeof count === "number" ? count : 0,
            task_ids: taskIds,
        }),
    };
}

async function changeStatus(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const columnId = requireString(arguments_.column_id, "column_id");
    await rpcResult(
        context.supabase.rpc("change_task_status", {
            p_column_id: columnId,
            p_task_id: taskId,
        })
    );

    // Naming is a hint: the status change already succeeded, so a failed
    // lookup only drops `git`.
    const { data: task } = await context.supabase
        .from("tasks")
        .select("task_key, title, task_type")
        .eq("id", taskId)
        .single();

    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            column_id: columnId,
            git: gitNamingOf(task),
            task_id: taskId,
        }),
    };
}

/** Deletes one of the caller's own comments. */
async function deleteComment(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const commentId = requireUuid(arguments_.comment_id, "comment_id");
    const { data, error } = await context.supabase
        .from("task_comments")
        .delete()
        .eq("id", commentId)
        .eq("author_id", context.user.id)
        .select("id");
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) throw new Error(COMMENT_NOT_YOURS);
    return {
        resourceId: commentId,
        resourceType: "comment",
        text: jsonText({ comment_id: commentId, deleted: true }),
    };
}

function displayName(profile: MemberProfile | null | undefined): string {
    if (!profile) return "";
    const composed = [profile.first_name, profile.last_name]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(" ");
    return composed || profile.username?.trim() || "";
}

function firstOf<T>(value: null | T | T[] | undefined): null | T {
    if (!value) return null;
    return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** Task activity as the drawer feed reads it (`fetchTaskActivity`). */
async function getTaskActivity(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const limit = clampLimit(
        typeof arguments_.limit === "number" ? arguments_.limit : undefined
    );
    const { data, error } = await context.supabase
        .from("activity_log")
        .select(
            "id, action, metadata, created_at, user_id, user:profiles!activity_log_user_id_fkey(id, username, first_name, last_name)"
        )
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) throw new Error(error.message);

    const activity = (data ?? []).map((row) => {
        const profile = firstOf(row.user);
        const metadata = asRecord(row.metadata);
        const changes = Array.isArray(metadata.changes)
            ? metadata.changes.map((change) => {
                  const item = asRecord(change);
                  return {
                      after: item.to ?? null,
                      before: item.from ?? null,
                      field: item.field,
                  };
              })
            : [];
        // As `parseMetadata`: a GitHub merge sync row carries its source and
        // the Task key that auto-linked it; a system row has neither.
        const autoLinkKey = asRecord(metadata.auto_link).key;
        return {
            actor: row.user_id
                ? { name: displayName(profile), user_id: row.user_id }
                : null,
            auto_link_key: typeof autoLinkKey === "string" ? autoLinkKey : null,
            changes,
            created_at: row.created_at,
            id: row.id,
            kind: row.action,
            source:
                metadata.source === "github_webhook" ? "github_webhook" : null,
        };
    });
    return { text: jsonText({ activity }) };
}

async function linkTasks(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const sourceId = requireUuid(arguments_.source_task_id, "source_task_id");
    const targetId = requireUuid(arguments_.target_task_id, "target_task_id");
    const kind = requireString(arguments_.kind, "kind");
    if (!LINK_KINDS.has(kind)) {
        throw new ToolInputError("kind must be blocks or relates_to");
    }
    if (sourceId === targetId) {
        throw new ToolInputError("A Task cannot link to itself");
    }
    const id = await rpcResult(
        context.supabase.rpc("create_task_link", {
            p_kind: kind,
            p_source_task_id: sourceId,
            p_target_task_id: targetId,
        })
    );
    return {
        resourceId: sourceId,
        resourceType: "task",
        text: jsonText({
            kind,
            link_id: id,
            source_task_id: sourceId,
            target_task_id: targetId,
        }),
    };
}

async function listCustomFields(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const { data, error } = await customFieldDefinitions(projectId, context);
    if (error) throw new Error(error.message);
    return { text: jsonText({ custom_fields: data ?? [] }) };
}

async function listEpics(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const includeArchived = arguments_.include_archived === true;
    const rows = await rpcResult(
        context.supabase.rpc("project_epics", { p_project_id: projectId })
    );
    const epics = (rows ?? []).filter(
        (epic) => includeArchived || epic.archived_at === null
    );
    return { text: jsonText({ epics }) };
}

/** Team Owner + Team Members of the Project's Team — the assignee picker set. */
async function listMembers(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");

    const { data: projects, error: projectError } = await context.supabase
        .from("projects")
        .select("id, team_id, team:teams!projects_team_id_fkey(owner_id)")
        .eq("id", projectId)
        .limit(1);
    if (projectError) throw new Error(projectError.message);
    const project = projects?.[0];
    if (!project) throw new Error("Project not found");
    const ownerId = firstOf(project.team)?.owner_id ?? null;

    const { data: memberRows, error: membersError } = await context.supabase
        .from("team_members")
        .select(
            "user_id, role, profile:profiles!team_members_user_id_fkey(id, username, first_name, last_name)"
        )
        .eq("team_id", project.team_id)
        .order("created_at", { ascending: true });
    if (membersError) throw new Error(membersError.message);

    type Member = {
        is_owner: boolean;
        name: string;
        role: null | string;
        user_id: string;
        username: null | string;
    };
    const byId = new Map<string, Member>();

    if (ownerId) {
        const { data: owners, error: ownerError } = await context.supabase
            .from("profiles")
            .select("id, username, first_name, last_name")
            .eq("id", ownerId)
            .limit(1);
        if (ownerError) throw new Error(ownerError.message);
        const owner = owners?.[0];
        byId.set(ownerId, {
            is_owner: true,
            name: displayName(owner),
            role: "owner",
            user_id: ownerId,
            username: owner?.username ?? null,
        });
    }

    for (const row of memberRows ?? []) {
        if (byId.has(row.user_id)) continue;
        const profile = firstOf(row.profile);
        byId.set(row.user_id, {
            is_owner: false,
            name: displayName(profile),
            role: row.role,
            user_id: row.user_id,
            username: profile?.username ?? null,
        });
    }

    return {
        text: jsonText({
            members: [...byId.values()].toSorted((left, right) =>
                left.name.localeCompare(right.name)
            ),
        }),
    };
}

/**
 * Restores an archived Task as the app does (`restoreTaskRecord`): back on
 * its Board, in its column if the Board still has it (else the first one),
 * at the end of that column, and in the Backlog — archive cleared its Sprint —
 * except a Subtask, which the archive guard returns to its Parent Task's
 * Draft or Active Sprint.
 */
async function restoreTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const { data: rows, error } = await context.supabase
        .from("tasks")
        .select("id, board_id, status, archived_at")
        .eq("id", taskId)
        .limit(1);
    if (error) throw new Error(error.message);
    const task = rows?.[0];
    if (!task) throw new Error("Task not found");
    if (!task.archived_at) throw new ToolInputError("Task is not archived");

    const { data: columns, error: columnsError } = await context.supabase
        .from("board_columns")
        .select("id")
        .eq("board_id", task.board_id)
        .order("position");
    if (columnsError) throw new Error(columnsError.message);
    const columnIds = (columns ?? []).map((column) => column.id);
    const status = columnIds.includes(task.status) ? task.status : columnIds[0];
    if (!status) throw new Error("Cannot restore task: board has no columns");

    const { data: last, error: lastError } = await context.supabase
        .from("tasks")
        .select("position")
        .eq("board_id", task.board_id)
        .eq("status", status)
        .is("archived_at", null)
        .order("position", { ascending: false })
        .limit(1);
    if (lastError) throw new Error(lastError.message);
    const position = (last?.[0]?.position ?? -1) + 1;

    // RLS filters a Viewer's update to no row without an error; the archive
    // guard raises 42501 for a Contributor.
    const { data: restoredRows, error: restoreError } = await context.supabase
        .from("tasks")
        .update({ archived_at: null, position, status })
        .eq("id", taskId)
        .not("archived_at", "is", null)
        .select("id");
    if (restoreError) refusedAs(restoreError, RESTORE_REFUSED);
    if (!restoredRows || restoredRows.length === 0) {
        throw new Error(RESTORE_REFUSED);
    }

    const { data: restored, error: fetchError } = await context.supabase
        .from("tasks")
        .select(TASK_DETAIL_SELECT)
        .eq("id", taskId)
        .single();
    if (fetchError) throw new Error(fetchError.message);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task: restored }),
    };
}

/**
 * Writes a Custom field value the way the Task drawer does
 * (`upsertTaskCustomFieldValue`): trimmed, an empty value clears it. A field
 * the drawer would not show for the Task's type is refused, not stored.
 */
async function setCustomField(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const fieldId = requireUuid(arguments_.field_id, "field_id");
    if (arguments_.value !== null && typeof arguments_.value !== "string") {
        throw new ToolInputError("value must be a string or null");
    }
    const raw = arguments_.value ?? "";
    if (raw.length > MAX_CUSTOM_FIELD_VALUE_LENGTH) {
        throw new ToolInputError(
            `value must be at most ${MAX_CUSTOM_FIELD_VALUE_LENGTH} characters`
        );
    }
    const value = raw.trim();

    const [tasks, fields] = await Promise.all([
        context.supabase
            .from("tasks")
            .select("id, project_id, task_type")
            .eq("id", taskId)
            .limit(1),
        context.supabase
            .from("custom_field_definitions")
            .select("id, name, applies_to, project_id, system_key")
            .eq("id", fieldId)
            .limit(1),
    ]);
    if (tasks.error) throw new Error(tasks.error.message);
    if (fields.error) throw new Error(fields.error.message);
    const task = tasks.data?.[0];
    const field = fields.data?.[0];
    if (!task) throw new Error("Task not found");
    if (!field || field.system_key || field.project_id !== task.project_id) {
        throw new ToolInputError(
            "Custom field not found in the Task's project (see list_custom_fields)"
        );
    }
    if (!(field.applies_to as string[]).includes(task.task_type)) {
        throw new ToolInputError(
            `Custom field "${field.name}" does not apply to ${task.task_type} Tasks (applies to: ${field.applies_to.join(", ")})`
        );
    }

    if (value) {
        const { error } = await context.supabase
            .from("task_custom_field_values")
            .upsert(
                { field_id: fieldId, task_id: taskId, value },
                { onConflict: "task_id,field_id" }
            );
        if (error) refusedAs(error, CUSTOM_FIELD_REFUSED);
    } else {
        // RLS hides a value the caller may not clear, so an empty delete is
        // checked: a value still there was refused.
        const { data, error } = await context.supabase
            .from("task_custom_field_values")
            .delete()
            .eq("task_id", taskId)
            .eq("field_id", fieldId)
            .select("field_id");
        if (error) refusedAs(error, CUSTOM_FIELD_REFUSED);
        if (!data || data.length === 0) {
            const { data: still, error: stillError } = await context.supabase
                .from("task_custom_field_values")
                .select("field_id")
                .eq("task_id", taskId)
                .eq("field_id", fieldId)
                .limit(1);
            if (stillError) throw new Error(stillError.message);
            if (still && still.length > 0) {
                throw new Error(CUSTOM_FIELD_REFUSED);
            }
        }
    }
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            field_id: fieldId,
            name: field.name,
            task_id: taskId,
            value: value || null,
        }),
    };
}

/** Detaches from the current parent first: set_task_parent refuses a re-parent. */
async function setParent(
    taskId: string,
    parentId: null | string,
    context: ToolContext
): Promise<void> {
    const { data, error } = await context.supabase
        .from("tasks")
        .select("id, parent_id")
        .eq("id", taskId)
        .limit(1);
    if (error) throw new Error(error.message);
    const current = (data ?? [])[0] as
        undefined | { id: string; parent_id: null | string };
    if (!current) throw new Error("Task not found");
    if (current.parent_id === parentId) return;

    if (current.parent_id) {
        await rpcResult(
            context.supabase.rpc("clear_task_parent", { p_task_id: taskId })
        );
    }
    if (parentId) {
        await rpcResult(
            context.supabase.rpc("set_task_parent", {
                p_child_id: taskId,
                p_parent_id: parentId,
            })
        );
    }
}

/**
 * Sprint membership as the Backlog page sets it: `assign_tasks_to_sprint`,
 * appended at the end of the Sprint, or `null` for the Backlog. The Sprint
 * guard holds the rules: Manager+, a Draft / Active Sprint on the Task's
 * Board, never an Epic.
 */
async function setSprint(
    taskId: string,
    sprintId: null | string,
    context: ToolContext
): Promise<void> {
    let sprintPosition: null | number = null;
    if (sprintId) {
        const { data, error } = await context.supabase
            .from("tasks")
            .select("sprint_position")
            .eq("sprint_id", sprintId)
            .is("archived_at", null)
            .not("sprint_position", "is", null)
            .order("sprint_position", { ascending: false })
            .limit(1);
        if (error) throw new Error(error.message);
        sprintPosition = (data?.[0]?.sprint_position ?? -1) + 1;
    }
    await rpcResult(
        context.supabase.rpc("assign_tasks_to_sprint", {
            p_updates: [{ sprintId, sprintPosition, taskId }],
        })
    );
}

async function unlinkTasks(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const linkId = requireUuid(arguments_.link_id, "link_id");
    await rpcResult(
        context.supabase.rpc("delete_task_link", { p_link_id: linkId })
    );
    return {
        resourceId: linkId,
        resourceType: "task_link",
        text: jsonText({ deleted: true, link_id: linkId }),
    };
}

/**
 * Removes a Watch (`removeTaskWatch`). RLS hides a Watch the caller may not
 * remove, so an empty delete is checked: a Watch still there was refused.
 */
async function unwatchTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const userId =
        optionalUuid(arguments_.user_id, "user_id") ?? context.user.id;
    const { data, error } = await context.supabase
        .from("task_watchers")
        .delete()
        .eq("task_id", taskId)
        .eq("user_id", userId)
        .select("user_id");
    if (error) refusedAs(error, WATCH_REFUSED);
    if (!data || data.length === 0) {
        const { data: still, error: stillError } = await context.supabase
            .from("task_watchers")
            .select("user_id")
            .eq("task_id", taskId)
            .eq("user_id", userId)
            .limit(1);
        if (stillError) throw new Error(stillError.message);
        if (still && still.length > 0) throw new Error(WATCH_REFUSED);
    }
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task_id: taskId, user_id: userId, watching: false }),
    };
}

/** Edits one of the caller's own comments; same body rules as add_comment. */
async function updateComment(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const commentId = requireUuid(arguments_.comment_id, "comment_id");
    const body = requireString(arguments_.body, "body");
    if (body.length > MAX_COMMENT_LENGTH) {
        throw new ToolInputError("body is too long");
    }
    assertRichText(body, "body");
    const { data, error } = await context.supabase
        .from("task_comments")
        .update({ body })
        .eq("id", commentId)
        .eq("author_id", context.user.id)
        .select(COMMENT_SELECT);
    if (error) throw new Error(error.message);
    const comment = data?.[0];
    if (!comment) throw new Error(COMMENT_NOT_YOURS);
    return {
        resourceId: commentId,
        resourceType: "comment",
        text: jsonText({ comment }),
    };
}

async function updateTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const patch: Record<string, Json> = {};

    for (const field of UPDATE_TASK_FIELDS) {
        if (!(field in arguments_)) continue;
        const value = arguments_[field];
        if (field === "title") {
            const title = requireString(value, "title");
            if (title.length > MAX_TITLE_LENGTH) {
                throw new ToolInputError("title is too long");
            }
            patch.title = title;
            continue;
        }
        if (field === "description") {
            if (value != undefined && typeof value !== "string") {
                throw new ToolInputError("description must be a string");
            }
            if (
                typeof value === "string" &&
                value.length > MAX_DESCRIPTION_LENGTH
            ) {
                throw new ToolInputError("description is too long");
            }
            if (typeof value === "string") assertRichText(value, "description");
            patch.description = value ?? null;
            continue;
        }
        if (field === "priority") {
            if (value === null || value === "") {
                patch.priority = null;
            } else {
                const priority = requireString(value, "priority");
                if (!PRIORITIES.has(priority)) {
                    throw new ToolInputError("priority is invalid");
                }
                patch.priority = priority;
            }
            continue;
        }
        if (field === "task_type") {
            const taskType = requireString(value, "task_type");
            if (!TASK_TYPES.has(taskType)) {
                throw new ToolInputError("task_type is invalid");
            }
            patch.task_type = taskType;
            continue;
        }
        if (field === "assignee_id" || field === "epic_id") {
            patch[field] = value === null ? null : requireUuid(value, field);
            continue;
        }
        if (field === "epic_color") {
            if (value === null || value === "") {
                patch.epic_color = null;
            } else {
                const color = requireString(value, "epic_color");
                if (!EPIC_COLORS.has(color)) {
                    throw new ToolInputError("epic_color is invalid");
                }
                patch.epic_color = color;
            }
            continue;
        }
        if (field === "deadline") {
            patch.deadline = value === null ? null : deadlineOf(value);
            continue;
        }
        if (field === "estimate") {
            patch.estimate = value === null ? null : estimateOf(value);
        }
    }

    const nextLabels =
        arguments_.label_ids === undefined
            ? undefined
            : labelIdsOf(arguments_.label_ids);

    let nextSprint: null | string | undefined;
    if ("sprint_id" in arguments_) {
        const value = arguments_.sprint_id;
        nextSprint =
            value === null || value === ""
                ? null
                : value === ACTIVE_SPRINT
                  ? ACTIVE_SPRINT
                  : requireUuid(value, "sprint_id");
    }

    let nextParent: null | string | undefined;
    if ("parent_id" in arguments_) {
        nextParent =
            arguments_.parent_id === null || arguments_.parent_id === ""
                ? null
                : requireUuid(arguments_.parent_id, "parent_id");
        if (nextParent === taskId) {
            throw new ToolInputError("A Task cannot be its own parent");
        }
    }

    const hasDetails =
        Object.keys(patch).length > 0 || nextLabels !== undefined;
    if (!hasDetails && nextParent === undefined && nextSprint === undefined) {
        throw new ToolInputError("No updatable fields were provided");
    }

    // Parent first: a new Subtask must drop epic_id before details apply, and
    // a former Subtask may join an Epic in the same call.
    if (nextParent !== undefined) {
        await setParent(taskId, nextParent, context);
    }

    if (hasDetails) {
        const { error } = await context.supabase.rpc("update_task_details", {
            p_label_ids: nextLabels ?? undefined,
            p_patch: patch,
            p_task_id: taskId,
        });
        if (error) throw new Error(error.message);
    }

    // Last: a parent link may move the Task to another Board and Sprint.
    // Earlier steps are committed by then, so a refused Sprint says so.
    if (nextSprint !== undefined) {
        const saved = [
            ...(nextParent === undefined ? [] : ["parent_id"]),
            ...Object.keys(patch),
            ...(nextLabels === undefined ? [] : ["label_ids"]),
        ];
        try {
            // Resolved here, after a parent link may have moved the Board.
            const sprintId =
                nextSprint === ACTIVE_SPRINT
                    ? await activeSprintIdOf(
                          await boardIdOfTask(taskId, context),
                          context
                      )
                    : nextSprint;
            await setSprint(taskId, sprintId, context);
        } catch (error) {
            if (saved.length === 0) throw error;
            const reason =
                error instanceof Error ? error.message : String(error);
            throw new Error(
                `Saved ${saved.join(", ")}; only the Sprint change was refused: ${reason}`
            );
        }
    }

    const { data: task, error: fetchError } = await context.supabase
        .from("tasks")
        .select(TASK_DETAIL_SELECT)
        .eq("id", taskId)
        .single();
    if (fetchError) throw new Error(fetchError.message);

    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task }),
    };
}

/** Adds a Watch as the app does (`addTaskWatch`); RLS holds the Role rules. */
async function watchTask(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const userId =
        optionalUuid(arguments_.user_id, "user_id") ?? context.user.id;
    const { data: tasks, error: taskError } = await context.supabase
        .from("tasks")
        .select("id, project_id")
        .eq("id", taskId)
        .limit(1);
    if (taskError) throw new Error(taskError.message);
    const task = tasks?.[0];
    if (!task) throw new Error("Task not found");

    const { error } = await context.supabase.from("task_watchers").upsert(
        { project_id: task.project_id, task_id: taskId, user_id: userId },
        // DO NOTHING on an existing Watch: DO UPDATE would hit the
        // self-only UPDATE policy and refuse a Manager's re-add.
        { ignoreDuplicates: true, onConflict: "task_id,user_id" }
    );
    if (error) refusedAs(error, WATCH_REFUSED);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task_id: taskId, user_id: userId, watching: true }),
    };
}

const RICH_TEXT_SCHEMA_DESCRIPTION = `Rich text. ${RICH_TEXT_FORMAT_HINT}`;

const ESTIMATE_SCHEMA = {
    description: "Fibonacci story points (Manager+); null clears",
    enum: [...ESTIMATES, null],
    type: ["integer", "null"],
};

export const TOOLS: ToolDefinition[] = [
    {
        description:
            "Return the signed-in PlotOps user id, email, and OAuth client id.",
        handler: whoami,
        inputSchema: {
            additionalProperties: false,
            properties: {},
            type: "object",
        },
        name: "whoami",
        readOnly: true,
    },
    {
        description: "List PlotOps projects the signed-in user can view.",
        handler: listProjects,
        inputSchema: {
            additionalProperties: false,
            properties: {
                limit: { maximum: MAX_LIST_LIMIT, minimum: 1, type: "integer" },
            },
            type: "object",
        },
        name: "list_projects",
        readOnly: true,
    },
    {
        description:
            "List boards in a project, including columns (id, name, is_done).",
        handler: listBoards,
        inputSchema: {
            additionalProperties: false,
            properties: {
                project_id: { type: "string" },
            },
            required: ["project_id"],
            type: "object",
        },
        name: "list_boards",
        readOnly: true,
    },
    {
        description:
            "List people in a project's team (owner and members, any role) with user_id, display name and role. Use user_id for assignee_id or @mentions.",
        handler: listMembers,
        inputSchema: {
            additionalProperties: false,
            properties: {
                project_id: { type: "string" },
            },
            required: ["project_id"],
            type: "object",
        },
        name: "list_members",
        readOnly: true,
    },
    {
        description:
            "List Epics in a project with progress (task_count, done_count, points). Use id as epic_id on create_task / update_task.",
        handler: listEpics,
        inputSchema: {
            additionalProperties: false,
            properties: {
                include_archived: { type: "boolean" },
                project_id: { type: "string" },
            },
            required: ["project_id"],
            type: "object",
        },
        name: "list_epics",
        readOnly: true,
    },
    {
        description:
            "List a project's Labels (id, name, color, custom_color). Use id in label_ids on create_task / update_task, or label_id on list_tasks.",
        handler: listLabels,
        inputSchema: {
            additionalProperties: false,
            properties: {
                project_id: { type: "string" },
            },
            required: ["project_id"],
            type: "object",
        },
        name: "list_labels",
        readOnly: true,
    },
    {
        description:
            "Create a Label in a project (Manager+). Returns the Label with its id.",
        handler: createLabel,
        inputSchema: {
            additionalProperties: false,
            properties: {
                color: { enum: [...LABEL_COLORS], type: "string" },
                name: { type: "string" },
                project_id: { type: "string" },
            },
            required: ["project_id", "name", "color"],
            type: "object",
        },
        name: "create_label",
        readOnly: false,
    },
    {
        description: `List a board's Sprints, newest first: id, name, state (draft / active / closed / canceled), starts_on, ends_on. At most ${MAX_LIST_LIMIT} per call: when ${MAX_LIST_LIMIT} come back, call again with offset for older ones. Use id as sprint_id on create_task, update_task or list_tasks. A Closed Sprint keeps its completed Tasks: list them with list_tasks sprint_id (incomplete ones were carried over to the Backlog or another Sprint). Creating, starting and closing Sprints stays in the app.`,
        handler: listSprints,
        inputSchema: {
            additionalProperties: false,
            properties: {
                board_id: { type: "string" },
                offset: { minimum: 0, type: "integer" },
            },
            required: ["board_id"],
            type: "object",
        },
        name: "list_sprints",
        readOnly: true,
    },
    {
        description:
            "List tasks. Filter by project, board, column status, assignee (UUID from list_members, me, or unassigned), parent (Subtasks of a task), epic (Tasks in an Epic), Sprint (sprint_id from list_sprints, or backlog), Label (label_id from list_labels), task_type, priority, and title/key search. Archived Tasks are left out unless include_archived is true.",
        handler: listTasks,
        inputSchema: {
            additionalProperties: false,
            properties: {
                assignee_id: { type: "string" },
                backlog: {
                    description:
                        "Only Tasks in no Sprint (the Backlog). Not with sprint_id.",
                    type: "boolean",
                },
                board_id: { type: "string" },
                epic_id: {
                    description: "Only Tasks that belong to this Epic",
                    type: "string",
                },
                include_archived: { type: "boolean" },
                label_id: {
                    description: "Only Tasks carrying this Label",
                    type: "string",
                },
                limit: { maximum: MAX_LIST_LIMIT, minimum: 1, type: "integer" },
                offset: { minimum: 0, type: "integer" },
                parent_id: {
                    description: "Only Subtasks of this Parent Task",
                    type: "string",
                },
                priority: { enum: [...PRIORITIES], type: "string" },
                project_id: { type: "string" },
                q: { type: "string" },
                sprint_id: {
                    description:
                        "Only Tasks in this Sprint; for a Closed Sprint, the Tasks completed in it",
                    type: "string",
                },
                status: {
                    description: "Board column id",
                    type: "string",
                },
                task_type: { enum: [...TASK_TYPES], type: "string" },
            },
            type: "object",
        },
        name: "list_tasks",
        readOnly: true,
    },
    {
        description: `Read one task with its comments, labels, custom_fields (those that apply to its type: field_id, name, value), watchers (user_id, name) and structured relations: parent, subtasks, epic (epic_tasks when the task is an Epic) and links (blocks / blocked_by / relates_to, each with link_id). Archived Tasks only with include_archived. Change history: get_task_activity. ${GIT_NAMING_DESCRIPTION}`,
        handler: getTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                include_archived: {
                    description:
                        "Also find an archived Task (e.g. to restore_task it)",
                    type: "boolean",
                },
                project_id: { type: "string" },
                task_id: { type: "string" },
                task_key: {
                    description:
                        "Task key such as BUG-12, in any case (bug-12 works too)",
                    type: "string",
                },
            },
            type: "object",
        },
        name: "get_task",
        readOnly: true,
    },
    {
        description: `Create a task on a board. Status defaults to the first column; type defaults to the board setting (for a Subtask, the setting of its parent's board); author is the signed-in user. Set relations with fields, not description text: assignee_id (list_members), epic_id (list_epics), parent_id (creates a Subtask on the parent's board in one step: status is kept in the parent's board column with the same id and name, else the same name, else the same id, else the first column; it joins the parent's open Sprint, or keeps sprint_id on the parent's board when the parent has none, so with parent_id pass sprint_id only for a parent without an open Sprint). Add blocks/relates_to links afterwards with link_tasks. The result's task.sprint is where it landed (null = Backlog). ${GIT_NAMING_DESCRIPTION}`,
        handler: createTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                assignee_id: {
                    description: "user_id from list_members",
                    type: ["string", "null"],
                },
                board_id: { type: "string" },
                deadline: {
                    description: "Date, YYYY-MM-DD",
                    type: ["string", "null"],
                },
                description: {
                    description: RICH_TEXT_SCHEMA_DESCRIPTION,
                    type: "string",
                },
                epic_color: {
                    description: `Badge colour, only for task_type epic: ${[...EPIC_COLORS].join(", ")}`,
                    type: "string",
                },
                epic_id: {
                    description:
                        "Epic this task belongs to (id from list_epics). Not for Subtasks or Epics.",
                    type: "string",
                },
                estimate: ESTIMATE_SCHEMA,
                label_ids: {
                    description: "Label ids from list_labels",
                    items: { type: "string" },
                    type: "array",
                },
                parent_id: {
                    description:
                        "Parent Task id: makes this a Subtask. Parent cannot be an Epic or a Subtask.",
                    type: "string",
                },
                priority: {
                    enum: [...PRIORITIES, null],
                    type: ["string", "null"],
                },
                project_id: { type: "string" },
                sprint_id: {
                    description:
                        "Draft or Active Sprint on this board (list_sprints), or \"active\" for the board's Active Sprint (refused with the choices when it has none or several). Omitted: the Backlog, or for a Subtask its parent's open Sprint. When it is unclear the work is for now, omit it, then tell the user where the Task landed (the result's task.sprint; null = Backlog) and that it can be moved to the Active Sprint.",
                    type: "string",
                },
                status: { description: "Board column id", type: "string" },
                task_type: { enum: [...TASK_TYPES], type: "string" },
                title: { type: "string" },
            },
            required: ["board_id", "title"],
            type: "object",
        },
        name: "create_task",
        readOnly: false,
    },
    {
        description:
            "Update task fields (title, description, priority, deadline, assignee, type, estimate, epic, parent, labels, Sprint). Pass null to clear assignee_id, epic_id or parent_id; sprint_id null moves the task to the Backlog. Does not change status, author, or git/PR fields; use link_tasks for blocks/relates_to and set_custom_field for Custom fields.",
        handler: updateTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                assignee_id: {
                    description: "user_id from list_members; null unassigns",
                    type: ["string", "null"],
                },
                deadline: { type: ["string", "null"] },
                description: {
                    description: RICH_TEXT_SCHEMA_DESCRIPTION,
                    type: ["string", "null"],
                },
                epic_color: { type: ["string", "null"] },
                epic_id: {
                    description:
                        "Epic id from list_epics; null removes the task from its Epic",
                    type: ["string", "null"],
                },
                estimate: ESTIMATE_SCHEMA,
                label_ids: {
                    description:
                        "Label ids from list_labels; replaces the task's Labels",
                    items: { type: "string" },
                    type: "array",
                },
                parent_id: {
                    description:
                        "Parent Task id (makes this a Subtask, moving it to the parent's board); null turns a Subtask back into a root task",
                    type: ["string", "null"],
                },
                priority: {
                    enum: [...PRIORITIES, null],
                    type: ["string", "null"],
                },
                sprint_id: {
                    description:
                        "Manager+. Draft or Active Sprint on the task's board (list_sprints), or \"active\" for that board's Active Sprint (refused with the choices when it has none or several); null moves it to the Backlog. Not for Epics.",
                    type: ["string", "null"],
                },
                task_id: { type: "string" },
                task_type: { enum: [...TASK_TYPES], type: "string" },
                title: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "update_task",
        readOnly: false,
    },
    {
        description: `Move a task to another board column (status). Appends at the end of the column. Uses the same Done-column gates as the kanban board. ${GIT_NAMING_DESCRIPTION}`,
        handler: changeStatus,
        inputSchema: {
            additionalProperties: false,
            properties: {
                column_id: {
                    description: "Target board column id",
                    type: "string",
                },
                task_id: { type: "string" },
            },
            required: ["task_id", "column_id"],
            type: "object",
        },
        name: "change_status",
        readOnly: false,
    },
    {
        description:
            "Add a comment on a task. Optional parent_id replies to a root comment (one level).",
        handler: addComment,
        inputSchema: {
            additionalProperties: false,
            properties: {
                body: {
                    description: RICH_TEXT_SCHEMA_DESCRIPTION,
                    type: "string",
                },
                parent_id: { type: "string" },
                task_id: { type: "string" },
            },
            required: ["task_id", "body"],
            type: "object",
        },
        name: "add_comment",
        readOnly: false,
    },
    {
        description:
            "Edit one of your own comments (comment_id from get_task). Other people's comments are refused.",
        handler: updateComment,
        inputSchema: {
            additionalProperties: false,
            properties: {
                body: {
                    description: RICH_TEXT_SCHEMA_DESCRIPTION,
                    type: "string",
                },
                comment_id: { type: "string" },
            },
            required: ["comment_id", "body"],
            type: "object",
        },
        name: "update_comment",
        readOnly: false,
    },
    {
        description:
            "Delete one of your own comments (comment_id from get_task). Other people's comments are refused.",
        handler: deleteComment,
        inputSchema: {
            additionalProperties: false,
            properties: {
                comment_id: { type: "string" },
            },
            required: ["comment_id"],
            type: "object",
        },
        name: "delete_comment",
        readOnly: false,
    },
    {
        description: `Archive Tasks (Manager+), as the app does: reversible with restore_task, never a delete. Archiving removes a Task from its Sprint. A Parent Task is refused while it has active Subtasks unless they are archived in the same call. At most ${MAX_ARCHIVE_BATCH} Tasks, all in one project.`,
        handler: archiveTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                task_ids: {
                    items: { type: "string" },
                    maxItems: MAX_ARCHIVE_BATCH,
                    minItems: 1,
                    type: "array",
                },
            },
            required: ["task_ids"],
            type: "object",
        },
        name: "archive_task",
        readOnly: false,
    },
    {
        description:
            "Restore an archived Task: back on its board (its column, or the first column if that column is gone), at the end of the column, in the Backlog — not back into a Sprint, except a Subtask, which rejoins its Parent Task's open Sprint. Find archived Tasks with list_tasks include_archived.",
        handler: restoreTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                task_id: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "restore_task",
        readOnly: false,
    },
    {
        description:
            "List a project's Custom fields: id, name, applies_to (the Task types the field shows on), position. Definitions are managed in Project Settings.",
        handler: listCustomFields,
        inputSchema: {
            additionalProperties: false,
            properties: {
                project_id: { type: "string" },
            },
            required: ["project_id"],
            type: "object",
        },
        name: "list_custom_fields",
        readOnly: true,
    },
    {
        description:
            "Set a task's Custom field value (plain text). The field must apply to the task's type (applies_to from list_custom_fields), otherwise the call is refused. An empty value or null clears it.",
        handler: setCustomField,
        inputSchema: {
            additionalProperties: false,
            properties: {
                field_id: { type: "string" },
                task_id: { type: "string" },
                value: {
                    maxLength: MAX_CUSTOM_FIELD_VALUE_LENGTH,
                    type: ["string", "null"],
                },
            },
            required: ["task_id", "field_id", "value"],
            type: "object",
        },
        name: "set_custom_field",
        readOnly: false,
    },
    {
        description:
            "A task's activity, newest first: actor (user_id, name; null for automatic rows), kind, changes (field, before, after), source (github_webhook when GitHub made the change, else null), auto_link_key (the Task key GitHub auto-linked a branch or PR by, else null), created_at.",
        handler: getTaskActivity,
        inputSchema: {
            additionalProperties: false,
            properties: {
                limit: { maximum: MAX_LIST_LIMIT, minimum: 1, type: "integer" },
                task_id: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "get_task_activity",
        readOnly: true,
    },
    {
        description:
            "Watch a task (get its Notifications). Default: you. user_id (list_members) adds a Watch for another member — Contributor+ only.",
        handler: watchTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                task_id: { type: "string" },
                user_id: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "watch_task",
        readOnly: false,
    },
    {
        description:
            "Stop watching a task. Default: you. user_id removes another member's Watch — Contributor+ only.",
        handler: unwatchTask,
        inputSchema: {
            additionalProperties: false,
            properties: {
                task_id: { type: "string" },
                user_id: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "unwatch_task",
        readOnly: false,
    },
    {
        description:
            "Link two tasks in the same project, as in the task drawer. kind blocks: source blocks target (target cannot enter Done while source is open; cycles rejected). kind relates_to: undirected. Parent/Subtask pairs cannot be linked — use parent_id instead.",
        handler: linkTasks,
        inputSchema: {
            additionalProperties: false,
            properties: {
                kind: { enum: [...LINK_KINDS], type: "string" },
                source_task_id: { type: "string" },
                target_task_id: { type: "string" },
            },
            required: ["source_task_id", "target_task_id", "kind"],
            type: "object",
        },
        name: "link_tasks",
        readOnly: false,
    },
    {
        description: "Remove a task link by link_id (from get_task links).",
        handler: unlinkTasks,
        inputSchema: {
            additionalProperties: false,
            properties: {
                link_id: { type: "string" },
            },
            required: ["link_id"],
            type: "object",
        },
        name: "unlink_tasks",
        readOnly: false,
    },
];

export async function callTool(
    name: string,
    rawArguments: unknown,
    context: ToolContext
): Promise<ToolResult> {
    const tool = TOOLS.find((item) => item.name === name);
    if (!tool) {
        throw new ToolInputError(`Unknown tool: ${name}`);
    }
    return tool.handler(asRecord(rawArguments), context);
}

export function toolListPayload() {
    return {
        tools: TOOLS.map((tool) => ({
            annotations: { readOnlyHint: tool.readOnly },
            description: tool.description,
            inputSchema: tool.inputSchema,
            name: tool.name,
        })),
    };
}
