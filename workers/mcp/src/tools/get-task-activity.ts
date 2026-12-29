import { z } from "zod";

import { listLimitOf } from "../limits.ts";
import { displayName, firstOf } from "../profiles.ts";
import { LIMIT_INPUT } from "../tool-fields.ts";
import {
    asRecord,
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const GET_TASK_ACTIVITY_INPUT = z.strictObject({
    limit: LIMIT_INPUT,
    task_id: z.string(),
});

export const GET_TASK_ACTIVITY_TOOL = defineTool({
    description:
        "A task's activity, newest first: actor (user_id, name; null for automatic rows), kind, changes (field, before, after), source (github_webhook when GitHub made the change, else null), auto_link_key (the Task key GitHub auto-linked a branch or PR by, else null), created_at.",
    handler: getTaskActivity,
    input: GET_TASK_ACTIVITY_INPUT,
    name: "get_task_activity",
    readOnly: true,
});

/** Task activity as the drawer feed reads it (`fetchTaskActivity`). */
async function getTaskActivity(
    arguments_: z.infer<typeof GET_TASK_ACTIVITY_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const limit = listLimitOf(arguments_.limit);
    const { data, error } = await context.supabase
        .from("activity_log")
        .select(
            "id, action, metadata, created_at, user_id, user:profiles!activity_log_user_id_fkey(id, username, first_name, last_name)"
        )
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) throw new Error(error.message);

    const activity = (data ?? []).map((row) => {
        const profile = firstOf(row.user);
        const metadata = asRecord(row.metadata);
        const changes = Array.isArray(metadata.changes)
            ? metadata.changes.map((change) => {
                  const item = asRecord(change);
                  return {
                      after: item.to ?? null,
                      before: item.from ?? null,
                      field: item.field,
                  };
              })
            : [];
        // As `parseMetadata`: a GitHub merge sync row carries its source and
        // the Task key that auto-linked it; a system row has neither.
        const autoLinkKey = asRecord(metadata.auto_link).key;
        return {
            actor: row.user_id
                ? { name: displayName(profile), user_id: row.user_id }
                : null,
            auto_link_key: typeof autoLinkKey === "string" ? autoLinkKey : null,
            changes,
            created_at: row.created_at,
            id: row.id,
            kind: row.action,
            source:
                metadata.source === "github_webhook" ? "github_webhook" : null,
        };
    });
    return { text: jsonText({ activity }) };
}
