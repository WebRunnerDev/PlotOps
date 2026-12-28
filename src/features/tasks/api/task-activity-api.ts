import type {
    TaskActivityChange,
    TaskActivityEvent,
    TaskActivityMetadata,
} from "@/entities/task";
import type { Tables } from "@/shared/api/database";

import { formatProfileDisplayName } from "@/features/auth";
import { TASK_ACTIVITY_FEED_LIMIT } from "@/features/tasks/model/constants";
import { supabase } from "@/shared/api/supabase";

type DatabaseActivityLog = Pick<
    Tables<"activity_log">,
    "action" | "created_at" | "id" | "metadata" | "task_id"
> & {
    user: null | Pick<
        Tables<"profiles">,
        "avatar_url" | "first_name" | "id" | "last_name" | "username"
    >;
};

const ACTIVITY_SELECT = `
  id,
  task_id,
  project_id,
  user_id,
  action,
  metadata,
  created_at,
  user:profiles!activity_log_user_id_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  )
`;

export async function fetchTaskActivity(
    taskId: string,
    limit = TASK_ACTIVITY_FEED_LIMIT
) {
    const result = await supabase
        .from("activity_log")
        .select(ACTIVITY_SELECT)
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .limit(limit);

    return {
        ...result,
        data: result.data?.map((row) => mapActivity(row)),
    };
}

export function parseMetadata(raw: unknown): TaskActivityMetadata {
    if (!raw || typeof raw !== "object") {
        return { changes: [] };
    }

    const record = raw as {
        auto_link?: unknown;
        changes?: unknown;
        source?: unknown;
    };
    const changesRaw = record.changes;
    if (!Array.isArray(changesRaw)) {
        return { changes: [] };
    }

    const changes: TaskActivityChange[] = [];
    for (const item of changesRaw) {
        if (!item || typeof item !== "object") continue;
        const field = (item as { field?: unknown }).field;
        if (!isActivityField(field)) continue;
        changes.push({
            field,
            from: (item as { from?: unknown }).from,
            to: (item as { to?: unknown }).to,
        });
    }

    const autoLinkKey =
        record.auto_link && typeof record.auto_link === "object"
            ? (record.auto_link as { key?: unknown }).key
            : undefined;

    return {
        ...(typeof autoLinkKey === "string" ? { autoLinkKey } : {}),
        changes,
        source:
            record.source === "github_webhook" ? "github_webhook" : undefined,
    };
}

function isActivityField(value: unknown): value is TaskActivityChange["field"] {
    return (
        value === "archived" ||
        value === "assignee" ||
        value === "board" ||
        value === "branch" ||
        value === "deadline" ||
        value === "estimate" ||
        value === "labels" ||
        value === "parent" ||
        value === "pr" ||
        value === "priority" ||
        value === "status" ||
        value === "subtask" ||
        value === "task_link" ||
        value === "title" ||
        value === "type"
    );
}

function mapActivity(row: DatabaseActivityLog): TaskActivityEvent {
    const { user } = row;
    const name = user ? formatProfileDisplayName(user) : "";

    return {
        action: row.action,
        createdAt: row.created_at,
        id: row.id,
        metadata: parseMetadata(row.metadata),
        taskId: row.task_id,
        user:
            user && name
                ? {
                      avatarUrl: user.avatar_url ?? undefined,
                      id: user.id,
                      name,
                  }
                : undefined,
    };
}
