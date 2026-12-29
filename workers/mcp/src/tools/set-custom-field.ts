import { CUSTOM_FIELD_VALUE_MAX_LENGTH } from "@domain/text-limits.ts";
import { z } from "zod";

import { refusedAs } from "../refusals.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

/** RLS on `task_custom_field_values` (`can_edit_tasks`), in Role terms. */
const CUSTOM_FIELD_REFUSED = "Only Contributor+ can edit Custom fields";

const SET_CUSTOM_FIELD_INPUT = z.strictObject({
    field_id: z.string(),
    task_id: z.string(),
    value: z.string().max(CUSTOM_FIELD_VALUE_MAX_LENGTH).nullable(),
});

export const SET_CUSTOM_FIELD_TOOL = defineTool({
    description:
        "Set a task's Custom field value (plain text). The field must apply to the task's type (applies_to from list_custom_fields), otherwise the call is refused. An empty value or null clears it.",
    handler: setCustomField,
    input: SET_CUSTOM_FIELD_INPUT,
    name: "set_custom_field",
    readOnly: false,
});

/**
 * Writes a Custom field value the way the Task drawer does
 * (`upsertTaskCustomFieldValue`): trimmed, an empty value clears it. A field
 * the drawer would not show for the Task's type is refused, not stored.
 */
async function setCustomField(
    arguments_: z.infer<typeof SET_CUSTOM_FIELD_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const fieldId = requireUuid(arguments_.field_id, "field_id");
    const value = arguments_.value?.trim() ?? "";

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
