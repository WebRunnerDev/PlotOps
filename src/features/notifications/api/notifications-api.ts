import type {
    AssigneeChangeMetadata,
    AssignmentMetadata,
    AuthorChangeMetadata,
    BoardMoveMetadata,
    DeadlineChangeMetadata,
    MentionMetadata,
    Notification,
    NotificationKind,
    NotificationMetadata,
    PriorityChangeMetadata,
    StatusChangeMetadata,
    TaskWatcher,
} from "@/features/notifications/model/types";

import { formatProfileDisplayName } from "@/features/auth";
import { notificationSearchCopy } from "@/features/notifications/api/notification-search-copy";
import { expandNotificationSearchQuery } from "@/features/notifications/lib/expand-notification-search-query";
import { resolveNotificationActor } from "@/features/notifications/lib/resolve-notification-actor";
import { getSessionUser } from "@/shared/api/session-user";
import { supabase } from "@/shared/api/supabase";

type DatabaseNotificationRow = {
    actor_avatar_url?: null | string;
    actor_first_name?: null | string;
    actor_id?: null | string;
    actor_last_name?: null | string;
    actor_username?: null | string;
    created_at: string;
    id: string;
    kind: string;
    metadata: unknown;
    project_id: string;
    read_at: null | string;
    task_id: string;
    task_key: string;
    task_title: string;
};

type ProfileRow = {
    avatar_url: null | string;
    first_name: null | string;
    id: string;
    last_name: null | string;
    username: null | string;
};

export async function addTaskWatch(input: {
    projectId: string;
    taskId: string;
    userId?: string;
}) {
    const userId = await requireUserId();

    const { error } = await supabase.from("task_watchers").upsert(
        {
            project_id: input.projectId,
            task_id: input.taskId,
            user_id: input.userId ?? userId,
        },
        // DO NOTHING: DO UPDATE would check an existing row against the
        // self-only UPDATE policy and refuse a teammate's Watch (BUG-198).
        { ignoreDuplicates: true, onConflict: "task_id,user_id" }
    );

    if (error) throw error;
}

export async function cleanupNotificationsForUser() {
    const { error } = await supabase.rpc("cleanup_notifications_for_user");
    if (error) throw error;
}

export async function fetchNotificationsList(input: {
    limit: number;
    offset: number;
    projectId?: string;
    q?: string;
}): Promise<{
    items: Notification[];
}> {
    await requireUserId();
    const limit = Math.max(1, input.limit);
    const offset = Math.max(0, input.offset);
    const q = input.q?.trim() || null;
    const expansion = q
        ? expandNotificationSearchQuery(q, notificationSearchCopy)
        : { extraPatterns: [], matchedKinds: [] };

    const { data, error } = await supabase.rpc(
        "list_notifications_for_recipient",
        {
            p_extra_patterns:
                expansion.extraPatterns.length > 0
                    ? expansion.extraPatterns
                    : undefined,
            p_limit: limit,
            p_matched_kinds:
                expansion.matchedKinds.length > 0
                    ? expansion.matchedKinds
                    : undefined,
            p_offset: offset,
            p_project_id: input.projectId,
            p_q: q ?? undefined,
        }
    );
    if (error) throw error;

    const rows = (data ?? []) as DatabaseNotificationRow[];

    return {
        items: rows.map((row) => mapNotificationRow(row)),
    };
}

export async function fetchTaskNavigation(input: {
    taskId: string;
}): Promise<{ boardId: string; projectId: string }> {
    const { data, error } = await supabase
        .from("tasks")
        .select("project_id,board_id")
        .eq("id", input.taskId)
        .single();

    if (error) throw error;
    return {
        boardId: data.board_id,
        projectId: data.project_id,
    };
}

export async function fetchTaskWatchers(input: {
    projectId: string;
    taskId: string;
}): Promise<{ isWatching: boolean; watchers: TaskWatcher[] }> {
    const userId = await requireUserId();

    const { data, error } = await supabase
        .from("task_watchers")
        .select(
            `
          user:profiles!task_watchers_user_id_fkey(
            id,
            username,
            avatar_url,
            first_name,
            last_name
          )
        `
        )
        .eq("task_id", input.taskId)
        .eq("project_id", input.projectId);

    if (error) throw error;

    const watchers: TaskWatcher[] = [];
    for (const row of data ?? []) {
        const raw = (row as { user?: null | ProfileRow | ProfileRow[] }).user;
        const profile = Array.isArray(raw) ? (raw[0] ?? null) : (raw ?? null);
        if (!profile) continue;
        watchers.push({
            avatarUrl: profile.avatar_url,
            name: formatProfileDisplayName(profile) || profile.id,
            userId: profile.id,
        });
    }

    return {
        isWatching: watchers.some((watcher) => watcher.userId === userId),
        watchers,
    };
}

export async function fetchUnreadNotificationsCount(input: {
    projectId?: string;
}): Promise<number> {
    const userId = await requireUserId();
    let query = supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", userId)
        .is("read_at", null);

    if (input.projectId) {
        query = query.eq("project_id", input.projectId);
    }

    const { count, error } = await query;
    if (error) throw error;
    return count ?? 0;
}

export async function markAllNotificationsRead(input: { projectId?: string }) {
    const { error } = await supabase.rpc("mark_notifications_read_in_scope", {
        p_project_id: input.projectId,
    });
    if (error) throw error;
}

export async function markNotificationsRead(notificationIds: string[]) {
    if (notificationIds.length === 0) return;
    const { error } = await supabase.rpc("mark_notifications_read", {
        p_notification_ids: notificationIds,
    });
    if (error) throw error;
}

/** Recipient-only via RLS (`notifications_update_recipient_only`). */
export async function markNotificationsUnread(notificationIds: string[]) {
    if (notificationIds.length === 0) return;
    const userId = await requireUserId();
    const { error } = await supabase
        .from("notifications")
        .update({ read_at: null })
        .eq("recipient_id", userId)
        .in("id", notificationIds);
    if (error) throw error;
}

export async function removeTaskWatch(input: {
    taskId: string;
    userId?: string;
}) {
    const userId = await requireUserId();

    const { error } = await supabase
        .from("task_watchers")
        .delete()
        .eq("task_id", input.taskId)
        .eq("user_id", input.userId ?? userId);

    if (error) throw error;
}

function mapNotificationMetadata(
    kind: NotificationKind,
    metadata: unknown
): NotificationMetadata {
    if (!metadata || typeof metadata !== "object") {
        return {};
    }

    switch (kind) {
        case "assignee_change": {
            return metadata as AssigneeChangeMetadata;
        }
        case "assignment": {
            return metadata as AssignmentMetadata;
        }
        case "author_change": {
            return metadata as AuthorChangeMetadata;
        }
        case "board_move": {
            return metadata as BoardMoveMetadata;
        }
        case "deadline_change": {
            return metadata as DeadlineChangeMetadata;
        }
        case "mention": {
            return metadata as MentionMetadata;
        }
        case "priority_change": {
            return metadata as PriorityChangeMetadata;
        }
        case "status_change": {
            return metadata as StatusChangeMetadata;
        }
        default: {
            return metadata as Record<string, unknown>;
        }
    }
}

function mapNotificationRow(row: DatabaseNotificationRow): Notification {
    const kind = row.kind as NotificationKind;
    const metadata = mapNotificationMetadata(kind, row.metadata ?? {});
    return {
        actor: resolveNotificationActor({
            actorId: row.actor_id,
            metadata,
            profile: {
                avatarUrl: row.actor_avatar_url,
                firstName: row.actor_first_name,
                lastName: row.actor_last_name,
                username: row.actor_username,
            },
        }),
        createdAt: row.created_at,
        id: row.id,
        kind,
        metadata,
        projectId: row.project_id,
        readAt: row.read_at,
        taskId: row.task_id,
        taskKey: row.task_key,
        taskTitle: row.task_title,
    };
}

async function requireUserId() {
    const user = await getSessionUser();
    if (!user) throw new Error("Not authenticated");
    return user.id;
}
