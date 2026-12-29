import { z } from "zod";

import { customFieldDefinitions } from "../custom-fields.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_CUSTOM_FIELDS_INPUT = z.strictObject({ project_id: z.string() });

export const LIST_CUSTOM_FIELDS_TOOL = defineTool({
    description:
        "List a project's Custom fields: id, name, applies_to (the Task types the field shows on), position. Definitions are managed in Project Settings.",
    handler: listCustomFields,
    input: LIST_CUSTOM_FIELDS_INPUT,
    name: "list_custom_fields",
    readOnly: true,
});

async function listCustomFields(
    arguments_: z.infer<typeof LIST_CUSTOM_FIELDS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const { data, error } = await customFieldDefinitions(projectId, context);
    if (error) throw new Error(error.message);
    return { text: jsonText({ custom_fields: data ?? [] }) };
}
