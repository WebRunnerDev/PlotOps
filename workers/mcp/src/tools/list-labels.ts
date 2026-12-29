import { z } from "zod";

import { LABEL_SELECT } from "../selects.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_LABELS_INPUT = z.strictObject({ project_id: z.string() });

export const LIST_LABELS_TOOL = defineTool({
    description:
        "List a project's Labels (id, name, color, custom_color). Use id in label_ids on create_task / update_task, or label_id on list_tasks.",
    handler: listLabels,
    input: LIST_LABELS_INPUT,
    name: "list_labels",
    readOnly: true,
});

async function listLabels(
    arguments_: z.infer<typeof LIST_LABELS_INPUT>,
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
