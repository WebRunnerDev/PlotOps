import { LABEL_COLORS } from "@domain/task-values.ts";
import { z } from "zod";

import { refusedAs } from "../refusals.ts";
import { LABEL_SELECT } from "../selects.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const CREATE_LABEL_INPUT = z.strictObject({
    color: z.enum(LABEL_COLORS.toSorted()),
    name: z.string(),
    project_id: z.string(),
});

export const CREATE_LABEL_TOOL = defineTool({
    description:
        "Create a Label in a project (Manager+). Returns the Label with its id.",
    handler: createLabel,
    input: CREATE_LABEL_INPUT,
    name: "create_label",
    readOnly: false,
});

async function createLabel(
    arguments_: z.infer<typeof CREATE_LABEL_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const name = nonBlank(arguments_.name, "name");
    const { color } = arguments_;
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
