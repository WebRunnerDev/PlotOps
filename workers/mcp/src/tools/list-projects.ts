import { z } from "zod";

import { listLimitOf } from "../limits.ts";
import { LIMIT_INPUT } from "../tool-fields.ts";
import {
    defineTool,
    jsonText,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_PROJECTS_INPUT = z.strictObject({ limit: LIMIT_INPUT });

export const LIST_PROJECTS_TOOL = defineTool({
    description: "List PlotOps projects the signed-in user can view.",
    handler: listProjects,
    input: LIST_PROJECTS_INPUT,
    name: "list_projects",
    readOnly: true,
});

async function listProjects(
    arguments_: z.infer<typeof LIST_PROJECTS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const limit = listLimitOf(arguments_.limit);
    const { data, error } = await context.supabase
        .from("projects")
        .select("id, name, slug, team_id")
        .order("name")
        .limit(limit);
    if (error) throw new Error(error.message);
    return { text: jsonText({ projects: data ?? [] }) };
}
