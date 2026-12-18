import type { TaskComment } from "@/entities/task";

import { formatProfileDisplayName } from "@/features/auth";
import {
    COMMENT_THREADS_PER_PAGE,
    type CommentPageCursor,
    type TaskCommentsPage,
} from "@/features/tasks/lib/page-comment-threads";
import { getSessionUser } from "@/shared/api/session-user";
import { supabase } from "@/shared/api/supabase";

type DatabaseProfile = {
    avatar_url: null | string;
    first_name: null | string;
    id: string;
    last_name: null | string;
    username: null | string;
};

type DatabaseTaskComment = {
    author: DatabaseProfile | DatabaseProfile[] | null;
    author_id: null | string;
    body: string;
    created_at: string;
    id: string;
    parent_id: null | string;
    project_id: string;
    task_id: string;
    updated_at: string;
};

const COMMENT_SELECT = `
  id,
  task_id,
  project_id,
  author_id,
  parent_id,
  body,
  created_at,
  updated_at,
  author:profiles!task_comments_author_id_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  )
`;

export async function createTaskComment(input: {
    body: string;
    parentId?: null | string;
    projectId: string;
    taskId: string;
}) {
    const user = await getSessionUser();

    if (!user) {
        throw new Error("Not authenticated");
    }

    const result = await supabase
        .from("task_comments")
        .insert({
            author_id: user.id,
            body: input.body,
            parent_id: input.parentId ?? null,
            project_id: input.projectId,
            task_id: input.taskId,
        })
        .select(COMMENT_SELECT)
        .single();

    return {
        ...result,
        data: result.data
            ? mapComment(result.data as DatabaseTaskComment)
            : null,
    };
}

export async function deleteTaskComment(commentId: string) {
    return supabase.from("task_comments").delete().eq("id", commentId);
}

/**
 * One page of a Task's Comments: the `limit` newest thread roots older than
 * `cursor`, with every reply of those roots (replies hang on roots only,
 * one level), oldest first. The first page also counts every Comment.
 * Same paging as the Guest sandbox's (`pageCommentThreads`).
 */
export async function fetchTaskCommentsPage(
    taskId: string,
    cursor: CommentPageCursor | undefined,
    limit: number = COMMENT_THREADS_PER_PAGE
): Promise<TaskCommentsPage> {
    let rootsQuery = supabase
        .from("task_comments")
        .select(COMMENT_SELECT)
        .eq("task_id", taskId)
        .is("parent_id", null);
    if (cursor) {
        // Older than the cursor, the same time broken by id, as ordered.
        rootsQuery = rootsQuery.or(
            `created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`
        );
    }
    const [roots, count] = await Promise.all([
        rootsQuery
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit + 1),
        cursor
            ? undefined
            : supabase
                  .from("task_comments")
                  .select("id", { count: "exact", head: true })
                  .eq("task_id", taskId),
    ]);
    if (roots.error) throw roots.error;
    if (count?.error) throw count.error;

    const pageRoots = (roots.data as DatabaseTaskComment[]).slice(0, limit);
    const last = pageRoots.at(-1);
    let replies: DatabaseTaskComment[] = [];
    if (pageRoots.length > 0) {
        const result = await supabase
            .from("task_comments")
            .select(COMMENT_SELECT)
            .in(
                "parent_id",
                pageRoots.map((root) => root.id)
            )
            .order("created_at", { ascending: true });
        if (result.error) throw result.error;
        replies = result.data as DatabaseTaskComment[];
    }

    return {
        comments: [...pageRoots.toReversed(), ...replies].map((row) =>
            mapComment(row)
        ),
        next:
            roots.data.length > limit && last
                ? { createdAt: last.created_at, id: last.id }
                : undefined,
        total: count?.count ?? undefined,
    };
}

export async function updateTaskComment(commentId: string, body: string) {
    const result = await supabase
        .from("task_comments")
        .update({ body })
        .eq("id", commentId)
        .select(COMMENT_SELECT)
        .single();

    return {
        ...result,
        data: result.data
            ? mapComment(result.data as DatabaseTaskComment)
            : null,
    };
}

function asProfile(
    value: DatabaseProfile | DatabaseProfile[] | null | undefined
): DatabaseProfile | null {
    if (!value) return null;
    return Array.isArray(value) ? (value[0] ?? null) : value;
}

function mapComment(row: DatabaseTaskComment): TaskComment {
    const author = asProfile(row.author);
    const name = author ? formatProfileDisplayName(author) : "";

    return {
        author:
            author && name
                ? {
                      avatarUrl: author.avatar_url ?? undefined,
                      id: author.id,
                      name,
                  }
                : undefined,
        body: row.body,
        createdAt: row.created_at,
        id: row.id,
        parentId: row.parent_id,
        taskId: row.task_id,
        updatedAt: row.updated_at,
    };
}
