import { z } from "zod";

import { customFieldDefinitions } from "../custom-fields.ts";
import { GIT_NAMING_DESCRIPTION, gitNamingOf } from "../git-naming.ts";
import { MAX_LIST_LIMIT } from "../limits.ts";
import { displayName, firstOf } from "../profiles.ts";
import { TASK_DETAIL_SELECT } from "../selects.ts";
import {
    loadCommentPage,
    TASK_CONTENT_DESCRIPTION,
    taskContentOf,
} from "../task-content.ts";
import { ambiguousKeyRefusal } from "../task-lookup.ts";
import {
    defineTool,
    jsonText,
    optionalUuid,
    taskKeyOf,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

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

const TASK_REF_SELECT = "id, task_key, title, task_type, status, archived_at";

const GET_TASK_INPUT = z.strictObject({
    include_archived: z
        .boolean()
        .describe("Also find an archived Task (e.g. to restore_task it)")
        .optional(),
    project_id: z
        .string()
        .describe(
            "Task keys repeat across Projects: pass project_id with task_key when you know the Project"
        )
        .optional(),
    task_id: z.string().optional(),
    task_key: z
        .string()
        .describe("Task key such as BUG-12, in any case (bug-12 works too)")
        .optional(),
});

export const GET_TASK_TOOL = defineTool({
    description: `Read one task by task_id or task_key (keys repeat across Projects: pass project_id with task_key when you know it) with its comments, labels, custom_fields (those that apply to its type: field_id, name, value), watchers (user_id, name) and structured relations: parent, subtasks, epic (epic_tasks when the task is an Epic) and links (blocks / blocked_by / relates_to, each with link_id). Archived Tasks only with include_archived. Change history: get_task_activity. ${TASK_CONTENT_DESCRIPTION} ${GIT_NAMING_DESCRIPTION}`,
    handler: getTask,
    input: GET_TASK_INPUT,
    name: "get_task",
    readOnly: true,
});

async function getTask(
    arguments_: z.infer<typeof GET_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    // Agents pass the key as the person typed it ("bug-12"), often as
    // task_id: both are read as the key, which is always upper case.
    const idAsKey = taskKeyOf(arguments_.task_id);
    const taskId = idAsKey
        ? undefined
        : optionalUuid(arguments_.task_id, "task_id");
    const taskKey = (arguments_.task_key?.trim() || idAsKey)?.toUpperCase();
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
    if (rows.length > 1 && taskKey) {
        throw await ambiguousKeyRefusal(taskKey, includeArchived, context);
    }
    const task = rows[0]!;

    const { data: labels, error: labelsError } = await context.supabase
        .from("task_labels")
        .select("label_id, labels(id, name, color)")
        .eq("task_id", task.id);
    if (labelsError) throw new Error(labelsError.message);

    const [comments, relations, customFields, watchers] = await Promise.all([
        loadCommentPage(task.id, 0, context),
        loadRelations(task, context),
        loadCustomFieldValues(task, context),
        loadWatchers(task.id, context),
    ]);

    return {
        resourceId: task.id,
        resourceType: "task",
        text: jsonText({
            ...taskContentOf(task, comments, customFields),
            git: gitNamingOf(task),
            labels: labels ?? [],
            ...relations,
            watchers,
        }),
    };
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
