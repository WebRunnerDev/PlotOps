import { z } from "zod";

import { rpcResult } from "../supabase.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const UNLINK_TASKS_INPUT = z.strictObject({ link_id: z.string() });

export const UNLINK_TASKS_TOOL = defineTool({
    description: "Remove a task link by link_id (from get_task links).",
    handler: unlinkTasks,
    input: UNLINK_TASKS_INPUT,
    name: "unlink_tasks",
    readOnly: false,
});

async function unlinkTasks(
    arguments_: z.infer<typeof UNLINK_TASKS_INPUT>,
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
