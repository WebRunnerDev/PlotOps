import { z } from "zod";

import { rpcResult } from "../supabase.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_EPICS_INPUT = z.strictObject({
    include_archived: z.boolean().optional(),
    project_id: z.string(),
});

export const LIST_EPICS_TOOL = defineTool({
    description:
        "List Epics in a project with progress (task_count, done_count, points). Use id as epic_id on create_task / update_task.",
    handler: listEpics,
    input: LIST_EPICS_INPUT,
    name: "list_epics",
    readOnly: true,
});

async function listEpics(
    arguments_: z.infer<typeof LIST_EPICS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const includeArchived = arguments_.include_archived === true;
    const rows = await rpcResult(
        context.supabase.rpc("project_epics", { p_project_id: projectId })
    );
    const epics = (rows ?? []).filter(
        (epic) => includeArchived || epic.archived_at === null
    );
    return { text: jsonText({ epics }) };
}
