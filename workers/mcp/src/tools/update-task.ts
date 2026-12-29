import { isEpicColor } from "@domain/task-values.ts";
import {
    TASK_DESCRIPTION_MAX_LENGTH,
    TASK_TITLE_MAX_LENGTH,
} from "@domain/text-limits.ts";
import { z } from "zod";

import type { Json } from "../../../../src/shared/api/database.types.ts";

import { ACTIVE_SPRINT, activeSprintIdOf } from "../active-sprint.ts";
import { assertRichText, RICH_TEXT_SCHEMA_DESCRIPTION } from "../rich-text.ts";
import { TASK_DETAIL_SELECT } from "../selects.ts";
import { rpcResult } from "../supabase.ts";
import { TASK_ECHO_DESCRIPTION, taskPreviewOf } from "../task-content.ts";
import { partialSaveRefusal } from "../task-lookup.ts";
import { deadlineOf, EPIC_COLOR_REFUSAL, labelIdsOf } from "../task-write.ts";
import {
    ESTIMATE_INPUT,
    PRIORITY_INPUT,
    TASK_TYPE_INPUT,
} from "../tool-fields.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const UPDATE_TASK_INPUT = z.strictObject({
    assignee_id: z
        .string()
        .nullable()
        .describe("user_id from list_members; null unassigns")
        .optional(),
    deadline: z.string().nullable().optional(),
    description: z
        .string()
        .nullable()
        .describe(RICH_TEXT_SCHEMA_DESCRIPTION)
        .optional(),
    epic_color: z.string().nullable().optional(),
    epic_id: z
        .string()
        .nullable()
        .describe(
            "Epic id from list_epics; null removes the task from its Epic"
        )
        .optional(),
    estimate: ESTIMATE_INPUT,
    label_ids: z
        .array(z.string())
        .describe("Label ids from list_labels; replaces the task's Labels")
        .optional(),
    parent_id: z
        .string()
        .nullable()
        .describe(
            "Parent Task id (makes this a Subtask, moving it to the parent's board); null turns a Subtask back into a root task"
        )
        .optional(),
    priority: PRIORITY_INPUT,
    sprint_id: z
        .string()
        .nullable()
        .describe(
            "Manager+. Draft or Active Sprint on the task's board (list_sprints), or \"active\" for that board's Active Sprint (refused with the choices when it has none or several); null moves it to the Backlog. Not for Epics."
        )
        .optional(),
    task_id: z.string(),
    task_type: TASK_TYPE_INPUT,
    title: z.string().optional(),
});

export const UPDATE_TASK_TOOL = defineTool({
    description: `Update task fields (title, description, priority, deadline, assignee, type, estimate, epic, parent, labels, Sprint). Pass null to clear assignee_id, epic_id or parent_id; sprint_id null moves the task to the Backlog. Does not change status, author, or git/PR fields; use link_tasks for blocks/relates_to and set_custom_field for Custom fields. Returns the task. ${TASK_ECHO_DESCRIPTION}`,
    handler: updateTask,
    input: UPDATE_TASK_INPUT,
    name: "update_task",
    readOnly: false,
});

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

async function updateTask(
    arguments_: z.infer<typeof UPDATE_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const patch: Record<string, Json> = {};

    // In this order, which a refused Sprint's "Saved …" message lists.
    if (arguments_.assignee_id !== undefined) {
        patch.assignee_id =
            arguments_.assignee_id === null
                ? null
                : requireUuid(arguments_.assignee_id, "assignee_id");
    }
    if (arguments_.deadline !== undefined) {
        patch.deadline =
            arguments_.deadline === null
                ? null
                : deadlineOf(arguments_.deadline);
    }
    if (arguments_.description !== undefined) {
        const { description } = arguments_;
        if (description !== null) {
            if (description.length > TASK_DESCRIPTION_MAX_LENGTH) {
                throw new ToolInputError("description is too long");
            }
            assertRichText(description, "description");
        }
        patch.description = description;
    }
    if (arguments_.epic_color !== undefined) {
        const color = arguments_.epic_color?.trim() ?? null;
        if (color !== null && !isEpicColor(color)) {
            throw new ToolInputError(`${EPIC_COLOR_REFUSAL}, or null`);
        }
        patch.epic_color = color;
    }
    if (arguments_.epic_id !== undefined) {
        patch.epic_id =
            arguments_.epic_id === null
                ? null
                : requireUuid(arguments_.epic_id, "epic_id");
    }
    if (arguments_.estimate !== undefined) {
        patch.estimate = arguments_.estimate;
    }
    if (arguments_.priority !== undefined) {
        patch.priority = arguments_.priority;
    }
    if (arguments_.task_type !== undefined) {
        patch.task_type = arguments_.task_type;
    }
    if (arguments_.title !== undefined) {
        const title = nonBlank(arguments_.title, "title");
        if (title.length > TASK_TITLE_MAX_LENGTH) {
            throw new ToolInputError("title is too long");
        }
        patch.title = title;
    }

    const nextLabels =
        arguments_.label_ids === undefined
            ? undefined
            : labelIdsOf(arguments_.label_ids);

    let nextSprint: null | string | undefined;
    if (arguments_.sprint_id !== undefined) {
        const value = arguments_.sprint_id;
        if (value === "") {
            throw new ToolInputError(
                "sprint_id must not be empty; null moves the Task to the Backlog"
            );
        }
        nextSprint =
            value === null
                ? null
                : value === ACTIVE_SPRINT
                  ? ACTIVE_SPRINT
                  : requireUuid(value, "sprint_id");
    }

    let nextParent: null | string | undefined;
    if (arguments_.parent_id !== undefined) {
        if (arguments_.parent_id === "") {
            throw new ToolInputError(
                "parent_id must not be empty; null turns a Subtask back into a root task"
            );
        }
        nextParent =
            arguments_.parent_id === null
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
            throw partialSaveRefusal(saved, error);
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
        text: jsonText({ task: task && taskPreviewOf(task) }),
    };
}
