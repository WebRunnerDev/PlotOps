import { z } from "zod";

import { listOffsetOf, MAX_LIST_LIMIT } from "../limits.ts";
import { OFFSET_INPUT } from "../tool-fields.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_SPRINTS_INPUT = z.strictObject({
    board_id: z.string(),
    offset: OFFSET_INPUT,
});

export const LIST_SPRINTS_TOOL = defineTool({
    description: `List a board's Sprints, newest first: id, name, state (draft / active / closed / canceled), starts_on, ends_on. At most ${MAX_LIST_LIMIT} per call: when ${MAX_LIST_LIMIT} come back, call again with offset for older ones. Use id as sprint_id on create_task, update_task or list_tasks. A Closed Sprint keeps its completed Tasks: list them with list_tasks sprint_id (incomplete ones were carried over to the Backlog or another Sprint). Creating, starting and closing Sprints stays in the app.`,
    handler: listSprints,
    input: LIST_SPRINTS_INPUT,
    name: "list_sprints",
    readOnly: true,
});

/** Read-only: creating, starting and closing Sprints stays in the app. */
async function listSprints(
    arguments_: z.infer<typeof LIST_SPRINTS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const boardId = requireUuid(arguments_.board_id, "board_id");
    const offset = listOffsetOf(arguments_.offset);
    const { data, error } = await context.supabase
        .from("sprints")
        .select("id, name, state, starts_on, ends_on")
        .eq("board_id", boardId)
        .order("created_at", { ascending: false })
        .range(offset, offset + MAX_LIST_LIMIT - 1);
    if (error) throw new Error(error.message);
    return { text: jsonText({ sprints: data ?? [] }) };
}
