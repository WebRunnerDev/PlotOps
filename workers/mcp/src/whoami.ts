import type { ToolContext, ToolDefinition, ToolResult } from "./tool-io.ts";

import { jsonText } from "./tool-io.ts";

export const WHOAMI_TOOL: ToolDefinition = {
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
};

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
