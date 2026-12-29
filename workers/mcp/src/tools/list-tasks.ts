import { z } from "zod";

import { listLimitOf, listOffsetOf, MAX_SEARCH_LENGTH } from "../limits.ts";
import { TASK_LIST_SELECT } from "../selects.ts";
import { LIST_TASKS_SCOPE, requireListTasksScope } from "../task-lookup.ts";
import {
    LIMIT_INPUT,
    OFFSET_INPUT,
    PRIORITIES,
    TASK_TYPE_INPUT,
} from "../tool-fields.ts";
import {
    defineTool,
    jsonText,
    optionalUuid,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const LIST_TASKS_INPUT = z.strictObject({
    assignee_id: z.string().optional(),
    backlog: z
        .boolean()
        .describe("Only Tasks in no Sprint (the Backlog). Not with sprint_id.")
        .optional(),
    board_id: z.string().optional(),
    epic_id: z
        .string()
        .describe("Only Tasks that belong to this Epic")
        .optional(),
    include_archived: z.boolean().optional(),
    label_id: z.string().describe("Only Tasks carrying this Label").optional(),
    limit: LIMIT_INPUT,
    offset: OFFSET_INPUT,
    parent_id: z
        .string()
        .describe("Only Subtasks of this Parent Task")
        .optional(),
    priority: z.enum(PRIORITIES).optional(),
    project_id: z.string().optional(),
    q: z.string().optional(),
    sprint_id: z
        .string()
        .describe(
            "Only Tasks in this Sprint; for a Closed Sprint, the Tasks completed in it"
        )
        .optional(),
    status: z.string().describe("Board column id").optional(),
    task_type: TASK_TYPE_INPUT,
});

export const LIST_TASKS_TOOL = defineTool({
    description: `List tasks. Needs ${LIST_TASKS_SCOPE}. Read a known key with get_task, not q. Filter by project, board, column status, assignee (UUID from list_members, me, or unassigned), parent (Subtasks of a task), epic (Tasks in an Epic), Sprint (sprint_id from list_sprints, or backlog), Label (label_id from list_labels), task_type, priority, and title/key search. Archived Tasks are left out unless include_archived is true.`,
    handler: listTasks,
    input: LIST_TASKS_INPUT,
    name: "list_tasks",
    readOnly: true,
});

function escapeIlike(value: string): string {
    return value
        .replaceAll("\\", "\\\\")
        .replaceAll("%", String.raw`\%`)
        .replaceAll("_", String.raw`\_`);
}

async function listTasks(
    arguments_: z.infer<typeof LIST_TASKS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = optionalUuid(arguments_.project_id, "project_id");
    const boardId = optionalUuid(arguments_.board_id, "board_id");
    const status = arguments_.status?.trim();
    const assignee = arguments_.assignee_id?.trim();
    const query = arguments_.q?.trim();
    const includeArchived = arguments_.include_archived === true;
    const limit = listLimitOf(arguments_.limit);
    const offset = listOffsetOf(arguments_.offset);

    const parentId = optionalUuid(arguments_.parent_id, "parent_id");
    const epicId = optionalUuid(arguments_.epic_id, "epic_id");
    const sprintId = optionalUuid(arguments_.sprint_id, "sprint_id");
    const labelId = optionalUuid(arguments_.label_id, "label_id");

    await requireListTasksScope(arguments_, context);
    if (query && query.length > MAX_SEARCH_LENGTH) {
        throw new ToolInputError(
            `q must be at most ${MAX_SEARCH_LENGTH} characters`
        );
    }

    const backlog = arguments_.backlog === true;
    if (sprintId && backlog) {
        throw new ToolInputError("Pass sprint_id or backlog, not both");
    }
    const { priority, task_type: taskType } = arguments_;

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

    if (parentId) request = request.eq("parent_id", parentId);
    if (epicId) request = request.eq("epic_id", epicId);
    if (sprintId) request = request.eq("sprint_id", sprintId);
    // Backlog = not in any Sprint; Epics never join Sprints nor show there.
    if (backlog) {
        request = request.is("sprint_id", null).neq("task_type", "epic");
    }
    if (labelId) request = request.eq("task_labels.label_id", labelId);
    if (taskType) request = request.eq("task_type", taskType);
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
