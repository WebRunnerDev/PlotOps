import type { EpicColor, TaskPriority, TaskType } from "@/entities/task";
import type { ListProvider } from "@/features/list/api/list-provider";
import type { ListTask } from "@/features/list/model/types";
import type { Database } from "@/shared/api/database.types";

import { toListRpcArguments } from "@/features/list/lib/list-query";
import { TASK_PRIORITIES, TASK_TYPES } from "@/features/tasks";
import { asJson } from "@/shared/api/database";
import { supabase } from "@/shared/api/supabase";

/**
 * A `list_query_tasks` row. The generated type marks every column non-null;
 * the left-joined ones (Assignee, Epic, Sprint, Parent…) are null when absent.
 */
type ListRow = {
    [Key in keyof RpcRow]: null | RpcRow[Key];
};

type RpcRow =
    Database["public"]["Functions"]["list_query_tasks"]["Returns"][number];

const PRIORITIES = new Set<string>(TASK_PRIORITIES);
const TYPES = new Set<string>(TASK_TYPES);

/** Real accounts: one `list_query_tasks` call per page. */
export const supabaseListProvider: ListProvider = {
    async fetchListPage({
        commentTaskIds,
        limit,
        offset,
        projectId,
        query,
        today,
    }) {
        const arguments_ = toListRpcArguments(query, today);
        const { data, error } = await supabase.rpc("list_query_tasks", {
            ...arguments_,
            p_comment_task_ids: commentTaskIds
                ? [...commentTaskIds]
                : undefined,
            p_conditions: asJson(arguments_.p_conditions),
            p_limit: limit,
            p_offset: offset,
            p_project_id: projectId,
        });
        if (error) throw error;

        const rows: ListRow[] = data;
        return {
            commentTaskIds: rows[0]?.comment_task_ids ?? undefined,
            tasks: rows.map((row) => mapListRow(row)),
            total: Number(rows[0]?.total_count ?? 0),
        };
    },
};

function mapListRow(row: ListRow): ListTask {
    return {
        archivedAt: row.archived_at ?? undefined,
        assignee: row.assignee_id
            ? {
                  avatarUrl: row.assignee_avatar_url ?? undefined,
                  id: row.assignee_id,
                  name: row.assignee_name ?? "",
              }
            : undefined,
        author: row.author_id
            ? { id: row.author_id, name: row.author_name ?? "" }
            : undefined,
        boardId: row.board_id ?? "",
        boardName: row.board_name ?? "",
        columnName: row.column_name ?? undefined,
        commentMatch:
            row.comment_id && row.comment_snippet
                ? {
                      authorName: row.comment_author_name ?? undefined,
                      createdAt: row.comment_created_at ?? "",
                      id: row.comment_id,
                      snippet: row.comment_snippet,
                  }
                : undefined,
        createdAt: row.created_at ?? "",
        deadline: row.deadline ?? undefined,
        epic:
            row.epic_id && row.epic_key
                ? {
                      color: (row.epic_color as EpicColor | null) ?? undefined,
                      id: row.epic_id,
                      key: row.epic_key,
                      title: row.epic_title ?? "",
                  }
                : undefined,
        estimate: row.estimate ?? undefined,
        hasOpenBlocker: row.has_open_blocker === true,
        hasPr: row.has_pr === true,
        id: row.id ?? "",
        isDone: row.is_done === true,
        key: row.task_key ?? "",
        labelIds: row.label_ids ?? [],
        parentId: row.parent_id ?? undefined,
        parentKey: row.parent_key ?? undefined,
        priority:
            row.priority && PRIORITIES.has(row.priority)
                ? (row.priority as TaskPriority)
                : undefined,
        prMerged: row.pr_merged === true,
        sprintId: row.sprint_id ?? undefined,
        sprintName: row.sprint_name ?? undefined,
        status: row.status ?? "",
        title: row.title ?? "",
        type:
            row.task_type && TYPES.has(row.task_type)
                ? (row.task_type as TaskType)
                : "task",
        updatedAt: row.updated_at ?? row.created_at ?? "",
    };
}
