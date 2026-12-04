import type {
    BoardTasksCache,
    EpicColor,
    ProjectEpic,
    Task,
    TaskDetails,
    TaskEstimate,
    TaskKeyMatch,
    TaskLinkKind,
    TaskPriority,
    TaskStatus,
    TaskType,
    TeamTask,
} from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { ProjectLabel } from "@/features/labels";
import type { TaskTreeMove } from "@/features/tasks/api/tasks-provider";

import { parseTaskEstimate } from "@/entities/task";
import { fetchBoardColumnIds } from "@/features/boards";
import { TASK_TITLE_MAX_LENGTH } from "@/features/tasks/model/constants";
import { resolveRestoreTaskStatus } from "@/features/tasks/model/resolve-restore-task-status";
import { asJson } from "@/shared/api/database";
import { supabase } from "@/shared/api/supabase";

import {
    type DatabaseBoardTask,
    type DatabaseProjectEpic,
    type DatabaseTaskBlockerLink,
    type DatabaseTaskDetails,
    type DatabaseTeamTask,
    mapDatabaseBoardTask,
    mapDatabaseProjectEpic,
    mapDatabaseTaskDetails,
    mapDatabaseTeamTask,
    openBlockerIdsByTask,
    parentIdsMissingFromRows,
    sortTasksByPosition,
    type TeamTaskColumn,
    teamTaskColumnKey,
    withResolvedParentKeys,
} from "./board-mappers";

export type ProjectBoard = {
    columns: BoardColumn[];
    labels: ProjectLabel[];
    taskPositions: Map<string, number>;
    tasks: Task[];
};

/** Where the blockers lookup reads `blocks` Task Links from. */
type BlockerScope = { projectId: string } | { taskId: string };

/**
 * Read every row of a list query, page by page: PostgREST cuts a response at
 * `max_rows` (1000), so a single request silently loses the tail (#426).
 * `page(from, to)` must order by a unique key, so pages neither overlap nor
 * skip rows.
 */
async function fetchAllPages<T>(
    page: (
        from: number,
        to: number
    ) => PromiseLike<{ data: unknown; error: unknown }>
): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += LIST_PAGE_SIZE) {
        const { data, error } = await page(from, from + LIST_PAGE_SIZE - 1);
        if (error) throw error;
        const chunk = (data ?? []) as T[];
        rows.push(...chunk);
        if (chunk.length < LIST_PAGE_SIZE) return rows;
    }
}

/** Refetch of one Task after a write that returns its id: the list shape. */
async function fetchListTaskById(taskId: string): Promise<Task> {
    const { data, error } = await supabase
        .from("tasks")
        .select(BOARD_TASK_SELECT)
        .eq("id", taskId)
        .single();

    if (error) throw error;
    const [task] = await mapListTaskRows([data as DatabaseBoardTask], {
        taskId,
    });
    return task;
}

/**
 * Not archived blockers of each blocked Task: `blocks` Task Links of the
 * Project (or of one Task), source archive only — no nested Task rows.
 */
async function fetchOpenBlockerIds(
    scope: BlockerScope
): Promise<Map<string, string[]>> {
    const links = await fetchAllPages<DatabaseTaskBlockerLink>((from, to) => {
        const query = supabase
            .from("task_links")
            .select(TASK_BLOCKER_SELECT)
            .eq("kind", "blocks");
        const scoped =
            "projectId" in scope
                ? query.eq("project_id", scope.projectId)
                : query.eq("target_task_id", scope.taskId);
        return scoped.order("id", { ascending: true }).range(from, to);
    });
    return openBlockerIdsByTask(links);
}

async function fetchParentReferences(
    parentIds: string[]
): Promise<Array<{ epic_id: null | string; id: string; task_key: string }>> {
    if (parentIds.length === 0) return [];
    const { data, error } = await supabase
        .from("tasks")
        .select("id, task_key, epic_id")
        .in("id", parentIds);
    if (error) throw error;
    return data ?? [];
}

/**
 * List rows → Tasks: resolves Parent keys missing from the rows and the open
 * blockers of `blockerScope`.
 */
async function mapListTaskRows(
    pagedRows: DatabaseBoardTask[],
    blockerScope?: BlockerScope
): Promise<Task[]> {
    if (pagedRows.length === 0) return [];
    // Offset pages can repeat a row that moved while they were read.
    const rows = uniqueRowsById(pagedRows);
    const missing = parentIdsMissingFromRows(rows);
    const [extraParents, blockers] = await Promise.all([
        fetchParentReferences(missing),
        blockerScope
            ? fetchOpenBlockerIds(blockerScope)
            : Promise.resolve(new Map<string, string[]>()),
    ]);
    return withResolvedParentKeys(rows, extraParents).map((row) =>
        mapDatabaseBoardTask(row, blockers.get(row.id))
    );
}

function normalizeTaskTitle(title: string): string {
    const trimmed = title.trim();
    if (!trimmed) {
        throw new Error("Task title is required");
    }
    if (trimmed.length > TASK_TITLE_MAX_LENGTH) {
        throw new Error(
            `Task title must be at most ${TASK_TITLE_MAX_LENGTH} characters`
        );
    }
    return trimmed;
}

/** Blockers scope of rows read from one Board: their Project, if any. */
function projectScopeOf(
    rows: readonly DatabaseBoardTask[]
): BlockerScope | undefined {
    const projectId = rows[0]?.project_id;
    return projectId ? { projectId } : undefined;
}

/** First copy of each row id, in order. */
function uniqueRowsById<T extends { id: string }>(rows: readonly T[]): T[] {
    const seen = new Set<string>();
    return rows.filter((row) => {
        if (seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
    });
}

/**
 * Board / Project list row (#426): no `description`, no Task Link embeds —
 * the drawer loads those by id (`TASK_DETAILS_SELECT`). Pinned by
 * `DatabaseBoardTask`.
 */
const BOARD_TASK_SELECT = `
  id,
  project_id,
  board_id,
  sprint_id,
  sprint_position,
  title,
  status,
  priority,
  estimate,
  deadline,
  assignee_id,
  author_id,
  archived_at,
  archived_by,
  position,
  linked_commit_sha,
  task_key,
  task_type,
  epic_id,
  epic_color,
  created_at,
  assignee:profiles!tasks_assignee_id_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  ),
  author:profiles!tasks_author_id_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  ),
  archived_by_profile:profiles!tasks_archived_by_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  ),
  task_labels (
    label_id
  ),
  git_links:task_git_links (
    id,
    repository_id,
    branch_name,
    pr_number,
    pr_state,
    pr_url,
    created_at
  ),
  parent_id
`;

/** What only the Task drawer reads, one Task at a time. */
const TASK_DETAILS_SELECT = `
  id,
  description,
  outgoing_links:task_links!task_links_source_task_id_fkey (
    id,
    kind,
    target:tasks!task_links_target_task_id_fkey (
      id,
      board_id,
      task_key,
      title,
      archived_at,
      status
    )
  ),
  incoming_links:task_links!task_links_target_task_id_fkey (
    id,
    kind,
    source:tasks!task_links_source_task_id_fkey (
      id,
      board_id,
      task_key,
      title,
      archived_at,
      status
    )
  )
`;

/** `blocks` Task Links for the open-blocker lookup: no nested Task rows. */
const TASK_BLOCKER_SELECT = `
  source_task_id,
  target_task_id,
  source:tasks!task_links_source_task_id_fkey (
    archived_at
  )
`;

/** PostgREST caps a response at 1000 rows (`max_rows`): lists page past it. */
const LIST_PAGE_SIZE = 1000;

/** Team Tasks rows: list fields only — no description, links, or labels. */
const TEAM_TASK_SELECT = `
  id,
  project_id,
  board_id,
  title,
  status,
  priority,
  deadline,
  task_key,
  task_type,
  created_at,
  assignee:profiles!tasks_assignee_id_fkey (
    id,
    username,
    avatar_url,
    first_name,
    last_name
  ),
  project:projects!inner (
    name,
    team_id
  ),
  board:boards!tasks_board_id_fkey (
    name
  )
`;

/** Optional create overrides for column / backlog quick-add. */
export type CreateTaskRecordExtras = {
    /** Pass `null` to force Unassigned (skips board auto-assign). */
    assigneeId?: null | string;
    /** Epic colour when creating an Epic. */
    epicColor?: EpicColor;
    /** Create straight into an Epic (root Stories / Tasks / Bugs only). */
    epicId?: string;
    /** Pass `null` for priority None. */
    priority?: null | TaskPriority;
};

export type TaskRecordPatch = {
    assignee_id?: null | string;
    author_id?: null | string;
    board_id?: string;
    branch_name?: null | string;
    deadline?: null | string;
    description?: null | string;
    /** Epics only; `null` falls back to the default colour in UI. */
    epic_color?: EpicColor | null;
    /** Root non-Epic Tasks only; `null` removes the Task from its Epic. */
    epic_id?: null | string;
    /** Pass `null` to clear estimate (unestimated). Manager+ only. */
    estimate?: null | TaskEstimate;
    /**
     * Git link `branch_name` / `pr_*` write (ADR 0036). An id the Task does
     * not hold yet adds a Git link with that id.
     */
    git_link_id?: string;
    linked_commit_sha?: null | string;
    position?: number;
    pr_number?: null | number;
    pr_state?: null | string;
    pr_url?: null | string;
    priority?: null | TaskPriority;
    /**
     * Git link target for `branch_name` / `pr_*`. Optional while the Project
     * has exactly one Repository (`update_task_details` resolves it).
     */
    repository_id?: string;
    status?: TaskStatus;
    task_type?: TaskType;
    title?: string;
};

/** `tasks` columns only — Git fields go through `updateTaskDetails`. */
export type TaskRowPatch = Omit<
    TaskRecordPatch,
    | "branch_name"
    | "git_link_id"
    | "pr_number"
    | "pr_state"
    | "pr_url"
    | "repository_id"
>;

/** Signal archive; DB trigger sets `archived_at` / `archived_by`. */
export async function archiveTaskRecord(taskId: string) {
    await archiveTaskRecords([taskId]);
}

/**
 * Bulk soft-archive via RPC (migration 20260811120000).
 * Writes activity rows server-side; returns how many tasks transitioned.
 */
export async function archiveTaskRecords(taskIds: string[]) {
    const uniqueIds = [...new Set(taskIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
        return { archivedCount: 0 };
    }

    const { data, error } = await supabase.rpc(
        "archive_tasks" as never,
        { p_task_ids: uniqueIds } as never
    );

    if (error) throw error;
    return { archivedCount: typeof data === "number" ? data : 0 };
}

export async function clearTaskParent(taskId: string) {
    const { error } = await supabase.rpc("clear_task_parent", {
        p_task_id: taskId,
    });
    if (error) throw error;

    return fetchListTaskById(taskId);
}

export async function createSubtaskRecord(
    parentId: string,
    title: string,
    taskType?: TaskType,
    sprintId?: string
) {
    const { data, error } = await supabase.rpc("create_subtask", {
        p_parent_id: parentId,
        p_sprint_id: sprintId,
        p_task_type: taskType,
        p_title: normalizeTaskTitle(title),
    });
    if (error) throw error;

    return fetchListTaskById(data);
}

export async function createTaskLinkRecord(
    sourceTaskId: string,
    targetTaskId: string,
    kind: TaskLinkKind
) {
    const { error } = await supabase.rpc("create_task_link", {
        p_kind: kind,
        p_source_task_id: sourceTaskId,
        p_target_task_id: targetTaskId,
    });
    if (error) throw error;

    return fetchListTaskById(sourceTaskId);
}

export async function createTaskRecord(
    projectId: string,
    boardId: string,
    status: TaskStatus,
    title: string,
    taskType?: TaskType,
    sprintId?: string,
    extras?: CreateTaskRecordExtras
) {
    const options: Record<string, unknown> = {
        project_id: projectId,
        status,
    };
    if (taskType !== undefined) {
        options.task_type = taskType;
    }
    if (sprintId) {
        options.sprint_id = sprintId;
    }
    if (extras?.assigneeId !== undefined) {
        options.assignee_id = extras.assigneeId;
    }
    if (extras?.priority !== undefined) {
        options.priority = extras.priority;
    }
    if (taskType === "epic") {
        options.epic_color = extras?.epicColor ?? null;
    } else if (extras?.epicId !== undefined) {
        options.epic_id = extras.epicId;
    }

    const { data, error } = await supabase.rpc("create_task", {
        p_board_id: boardId,
        p_options: asJson(options),
        p_title: normalizeTaskTitle(title),
    });
    if (error) throw error;

    return fetchListTaskById(data);
}

export async function deleteTaskLinkRecord(linkId: string) {
    const { error } = await supabase.rpc("delete_task_link", {
        p_link_id: linkId,
    });
    if (error) throw error;
}

export async function deleteTaskRecord(taskId: string) {
    const { error } = await supabase.from("tasks").delete().eq("id", taskId);
    if (error) throw error;
}

export async function fetchArchivedTasks(boardId: string): Promise<Task[]> {
    const rows = await fetchAllPages<DatabaseBoardTask>((from, to) =>
        supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("board_id", boardId)
            .not("archived_at", "is", null)
            .order("archived_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to)
    );
    // No blockers: the archive shows no blocker badge and no Done gate.
    return mapListTaskRows(rows);
}

/** Active Tasks of a Board, every page of them (#426). */
export async function fetchBoardTasks(
    boardId: string
): Promise<BoardTasksCache> {
    const taskRows = await fetchAllPages<DatabaseBoardTask>((from, to) =>
        supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("board_id", boardId)
            .is("archived_at", null)
            .order("position", { ascending: true })
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to)
    );
    const tasks = await mapListTaskRows(taskRows, projectScopeOf(taskRows));
    const taskPositions = new Map(
        taskRows.map((row) => [row.id, row.position] as const)
    );

    return {
        taskPositions,
        tasks: sortTasksByPosition(tasks, taskPositions),
    };
}

/** Every Epic in a Project (all Boards, archived included) with rollup progress. */
export async function fetchProjectEpics(
    projectId: string
): Promise<ProjectEpic[]> {
    const { data, error } = await supabase.rpc("project_epics", {
        p_project_id: projectId,
    });
    if (error) throw error;
    return ((data ?? []) as DatabaseProjectEpic[]).map((row) =>
        mapDatabaseProjectEpic(row)
    );
}

/** Tasks for a Project (all Boards) — palette search and similar.
 * By default excludes archived; pass `includeArchived` for opt-in archive search.
 */
export async function fetchProjectTasks(
    projectId: string,
    options?: { includeArchived?: boolean }
): Promise<Task[]> {
    const rows = await fetchAllPages<DatabaseBoardTask>((from, to) => {
        const query = supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("project_id", projectId);
        const scoped = options?.includeArchived
            ? query
            : query.is("archived_at", null);
        return scoped
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to);
    });
    return mapListTaskRows(rows, { projectId });
}

/**
 * A Task by its key (deep link), archived included: one query on the
 * Project's unique `(project_id, task_key)`. `null` when no Task has it.
 */
export async function fetchTaskByKey(
    projectId: string,
    taskKey: string
): Promise<null | TaskKeyMatch> {
    const { data, error } = await supabase
        .from("tasks")
        .select("id, board_id, task_key, archived_at")
        .eq("project_id", projectId)
        .eq("task_key", taskKey.trim().toUpperCase())
        .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return {
        archivedAt: data.archived_at ?? undefined,
        boardId: data.board_id,
        id: data.id,
        key: data.task_key,
    };
}

/** Description and Task Link peers of one Task — the drawer's (#426). */
export async function fetchTaskDetails(
    taskId: string
): Promise<null | TaskDetails> {
    const { data, error } = await supabase
        .from("tasks")
        .select(TASK_DETAILS_SELECT)
        .eq("id", taskId)
        .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return mapDatabaseTaskDetails(data as unknown as DatabaseTaskDetails);
}

/**
 * Team Tasks: active non-Epic Tasks across every Project of a Team.
 * RLS (`can_view_project`) already scopes rows to Teams the caller belongs to,
 * so a non-member gets an empty list rather than an error.
 */
export async function fetchTeamTasks(teamId: string): Promise<TeamTask[]> {
    const { data: columnRows, error: columnsError } = await supabase
        .from("board_columns")
        .select("id, board_id, name, is_done, project:projects!inner (team_id)")
        .eq("project.team_id", teamId);
    if (columnsError) throw columnsError;

    const columns = new Map<string, TeamTaskColumn>(
        (columnRows ?? []).map((row) => [
            teamTaskColumnKey(row.board_id, row.id),
            {
                boardId: row.board_id,
                id: row.id,
                isDone: row.is_done,
                name: row.name,
            },
        ])
    );

    const rows = await fetchAllPages<DatabaseTeamTask>((from, to) =>
        supabase
            .from("tasks")
            .select(TEAM_TASK_SELECT)
            .eq("project.team_id", teamId)
            .is("archived_at", null)
            .neq("task_type", "epic")
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to)
    );

    // Newest first: a Task created mid-read repeats a row on the next page.
    return uniqueRowsById(rows).map((row) => mapDatabaseTeamTask(row, columns));
}

/**
 * Board move of a Task and its Subtasks (and, optionally, into a Sprint there)
 * in one transaction: `move_task_tree_to_board`. Only `tasks` rows change —
 * Git links stay keyed by Task (ADR 0035).
 */
export async function moveTaskTreeToBoard(input: TaskTreeMove) {
    const { error } = await supabase.rpc("move_task_tree_to_board", {
        p_subtasks: asJson(
            input.subtasks.map((subtask) => ({
                id: subtask.taskId,
                status: subtask.status,
            }))
        ),
        p_target_board_id: input.targetBoardId,
        p_target_sprint_id: input.targetSprintId ?? undefined,
        p_target_status: input.targetStatus,
        p_task_id: input.taskId,
    });

    if (error) throw error;
}

export async function persistTaskMoves(
    boardId: string,
    updates: Array<{
        id: string;
        keepStatus?: true;
        position: number;
        status: TaskStatus;
    }>
) {
    if (updates.length === 0) return;

    // RPC from migration 20260731182459 — regenerate types after local DB includes it.
    // `keep_status` (20261204120000): only the position, and only while the
    // Task still has `status` (#424).
    const { error } = await supabase.rpc(
        "persist_task_moves" as never,
        {
            p_board_id: boardId,
            p_updates: asJson(
                updates.map((item) => ({
                    id: item.id,
                    ...(item.keepStatus ? { keep_status: true } : {}),
                    position: item.position,
                    status: item.status,
                }))
            ),
        } as never
    );

    if (error) throw error;
}

/** Replace Task labels atomically (single DB transaction via RPC). */
export async function replaceTaskLabels(taskId: string, labelIds: string[]) {
    const { error } = await supabase.rpc("replace_task_labels", {
        p_label_ids: labelIds,
        p_task_id: taskId,
    });

    if (error) throw error;
}

/** Restore to board; DB trigger clears archive columns. Re-appends to column. */
export async function restoreTaskRecord(taskId: string, boardId: string) {
    const { data: task, error: taskError } = await supabase
        .from("tasks")
        .select("status")
        .eq("id", taskId)
        .single();

    if (taskError) throw taskError;

    const columnIds = await fetchBoardColumnIds(boardId);
    const status = resolveRestoreTaskStatus(
        task.status as TaskStatus,
        columnIds
    );

    const { data: existing, error: existingError } = await supabase
        .from("tasks")
        .select("position")
        .eq("board_id", boardId)
        .eq("status", status)
        .is("archived_at", null)
        .order("position", { ascending: false })
        .limit(1);

    if (existingError) throw existingError;

    const position = (existing?.[0]?.position ?? -1) + 1;

    const { error } = await supabase
        .from("tasks")
        .update({
            archived_at: null,
            position,
            status,
        })
        .eq("id", taskId)
        .not("archived_at", "is", null);

    if (error) throw error;
}

export async function setTaskParent(childId: string, parentId: string) {
    const { error } = await supabase.rpc("set_task_parent", {
        p_child_id: childId,
        p_parent_id: parentId,
    });
    if (error) throw error;

    return fetchListTaskById(childId);
}

/**
 * Atomic task row patch + optional label replace (single DB transaction via RPC).
 * Pass `labelIds: undefined` to leave labels unchanged; `null` / `[]` clears them.
 */
export async function updateTaskDetails(
    taskId: string,
    patch: TaskRecordPatch,
    labelIds?: null | string[]
) {
    const withTitle =
        patch.title === undefined
            ? patch
            : { ...patch, title: normalizeTaskTitle(patch.title) };
    const nextPatch =
        withTitle.estimate === undefined
            ? withTitle
            : {
                  ...withTitle,
                  estimate: parseTaskEstimate(withTitle.estimate),
              };

    // RPC from migration 20260731182502 — regenerate types after local DB includes it.
    const { error } = await supabase.rpc(
        "update_task_details" as never,
        {
            p_label_ids: labelIds === undefined ? null : (labelIds ?? []),
            p_patch: asJson(nextPatch),
            p_task_id: taskId,
        } as never
    );

    if (error) throw error;
}

/** Row patch only — prefer `updateTaskDetails` when labels may change too. */
export async function updateTaskRecord(taskId: string, patch: TaskRowPatch) {
    const withTitle =
        patch.title === undefined
            ? patch
            : { ...patch, title: normalizeTaskTitle(patch.title) };
    const nextPatch =
        withTitle.estimate === undefined
            ? withTitle
            : {
                  ...withTitle,
                  estimate: parseTaskEstimate(withTitle.estimate),
              };

    const { error } = await supabase
        .from("tasks")
        .update(nextPatch)
        .eq("id", taskId);
    if (error) throw error;
}
