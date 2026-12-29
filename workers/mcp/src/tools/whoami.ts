import { z } from "zod";

import type { ToolContext, ToolResult } from "../tool-io.ts";

import { defineTool, jsonText } from "../tool-io.ts";

const WHOAMI_INPUT = z.strictObject({});

export const WHOAMI_TOOL = defineTool({
    description:
        "Return the signed-in PlotOps user id, email, and OAuth client id.",
    handler: whoami,
    input: WHOAMI_INPUT,
    name: "whoami",
    readOnly: true,
});

async function whoami(
    _arguments: z.infer<typeof WHOAMI_INPUT>,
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
