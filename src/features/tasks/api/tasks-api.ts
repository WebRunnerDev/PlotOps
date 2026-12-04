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
    type TeamTaskColumn,
    teamTaskColumnKey,
    withResolvedParentKeys,
} from "./board-mappers";

/**
 * A Task read again after a Realtime event (#427): the list shape, its
 * position and the Tasks it blocks, so one request does for the Board.
 */
export type ChangedTask = {
    /** Targets of this Task's `blocks` Task Links. */
    blocksTaskIds: string[];
    position: number;
    task: Task;
};

/** Parent fields a Subtask's badge and Epic read, by Parent id. */
export type KnownParents = ReadonlyMap<
    string,
    { epic_id: null | string; task_key: string }
>;

export type ProjectBoard = {
    columns: BoardColumn[];
    labels: ProjectLabel[];
    taskPositions: Map<string, number>;
    tasks: Task[];
};

/** Where the blockers lookup reads `blocks` Task Links from. */
type BlockerScope = { projectId: string } | { taskId: string };

/**
 * A list query, filtered but not yet ordered or limited: `fetchAllPages`
 * adds the keyset cursor on `id`.
 */
type ListQuery = {
    gt(column: "id", value: string): ListQuery;
    limit(count: number): PromiseLike<{ data: unknown; error: unknown }>;
    order(column: "id", options: { ascending: true }): ListQuery;
};

/**
 * Archive order: the latest archived Task first, then by id — what the
 * archive query asked the server for before keyset pages.
 */
function byArchivedLatestFirst(
    left: DatabaseBoardTask,
    right: DatabaseBoardTask
): number {
    return (
        compareTimestamps(right.archived_at ?? "", left.archived_at ?? "") ||
        compareIds(left.id, right.id)
    );
}

/**
 * Board order: Manual order (`position`), then the oldest Task first, then
 * by id — what the Board query asked the server for before keyset pages.
 */
function byManualOrder(
    left: DatabaseBoardTask,
    right: DatabaseBoardTask
): number {
    return (
        left.position - right.position ||
        compareTimestamps(left.created_at, right.created_at) ||
        compareIds(left.id, right.id)
    );
}

/**
 * Project and Team Tasks order: the newest Task first, then by id — what
 * those queries asked the server for before keyset pages.
 */
function byNewestFirst(
    left: { created_at: string; id: string },
    right: { created_at: string; id: string }
): number {
    return (
        compareTimestamps(right.created_at, left.created_at) ||
        compareIds(left.id, right.id)
    );
}

/** Code-unit order: how Postgres orders `uuid` (lowercase hex) keys. */
function compareIds(left: string, right: string): number {
    if (left === right) return 0;
    return left < right ? -1 : 1;
}

/**
 * Order of two PostgREST timestamps. `Date` stops at milliseconds; within
 * one millisecond the text decides, since PostgREST writes every value of a
 * column with the same offset and trims trailing zeros of the fraction.
 */
function compareTimestamps(left: string, right: string): number {
    return Date.parse(left) - Date.parse(right) || compareIds(left, right);
}

/**
 * Read every row of a list query, page by page: PostgREST cuts a response at
 * `max_rows`, so a single request silently loses the tail (#426). Keyset
 * pages on the primary key: each page asks for the rows after the last id
 * read, so a row archived, moved or created mid-read never shifts another
 * one past the cursor. Only an empty page ends the read — a short page may
 * be the server's `max_rows`, not the end. Rows come back in `id` order:
 * the caller sorts them for display.
 */
async function fetchAllPages<T extends { id: string }>(
    list: () => ListQuery
): Promise<T[]> {
    const rows: T[] = [];
    let afterId: string | undefined;
    for (;;) {
        const query = afterId === undefined ? list() : list().gt("id", afterId);
        const { data, error } = await query
            .order("id", { ascending: true })
            .limit(LIST_PAGE_SIZE);
        if (error) throw error;
        const chunk = (data ?? []) as T[];
        const lastId = chunk.at(-1)?.id;
        if (lastId === undefined) return rows;
        if (afterId !== undefined && compareIds(lastId, afterId) <= 0) {
            throw new Error("List paging did not advance past its cursor");
        }
        rows.push(...chunk);
        afterId = lastId;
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
    const links = await fetchAllPages<DatabaseTaskBlockerLink>(() => {
        const query = supabase
            .from("task_links")
            .select(TASK_BLOCKER_SELECT)
            .eq("kind", "blocks");
        return "projectId" in scope
            ? query.eq("project_id", scope.projectId)
            : query.eq("target_task_id", scope.taskId);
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
    rows: DatabaseBoardTask[],
    blockerScope?: BlockerScope
): Promise<Task[]> {
    if (rows.length === 0) return [];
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

/**
 * A list row plus its `blocks` Task Links both ways (#427): what a Realtime
 * event cannot tell about a Task, in one request.
 */
const CHANGED_TASK_SELECT = `${BOARD_TASK_SELECT},
  blocked_by:task_links!task_links_target_task_id_fkey (
    kind,
    source_task_id,
    source:tasks!task_links_source_task_id_fkey (
      archived_at
    )
  ),
  blocks:task_links!task_links_source_task_id_fkey (
    kind,
    target_task_id
  )
`;

/** Row of `CHANGED_TASK_SELECT`. */
type DatabaseChangedTask = DatabaseBoardTask & {
    blocked_by: Array<
        Omit<DatabaseTaskBlockerLink, "id" | "target_task_id"> & {
            kind: string;
        }
    > | null;
    blocks: Array<{ kind: string; target_task_id: string }> | null;
};

/** Ids a by-id read puts in one `in` filter, so its URL stays short. */
const CHANGED_TASK_IDS_PER_REQUEST = 100;

/** `blocks` Task Links for the open-blocker lookup: no nested Task rows. */
const TASK_BLOCKER_SELECT = `
  id,
  source_task_id,
  target_task_id,
  source:tasks!task_links_source_task_id_fkey (
    archived_at
  )
`;

/** Rows a list page asks for; the server may send fewer (`max_rows`). */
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
    const rows = await fetchAllPages<DatabaseBoardTask>(() =>
        supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("board_id", boardId)
            .not("archived_at", "is", null)
    );
    // No blockers: the archive shows no blocker badge and no Done gate.
    return mapListTaskRows(rows.toSorted(byArchivedLatestFirst));
}

/** Active Tasks of a Board, every page of them (#426). */
export async function fetchBoardTasks(
    boardId: string
): Promise<BoardTasksCache> {
    const taskRows = await fetchAllPages<DatabaseBoardTask>(() =>
        supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("board_id", boardId)
            .is("archived_at", null)
    );
    const rows = taskRows.toSorted(byManualOrder);
    const tasks = await mapListTaskRows(rows, projectScopeOf(rows));
    const taskPositions = new Map(
        rows.map((row) => [row.id, row.position] as const)
    );

    return { taskPositions, tasks };
}

/**
 * Tasks a Realtime event changed (#427), by id: one request per 100 ids,
 * plus one for Parents neither these rows nor `knownParents` hold. A Task the
 * caller can no longer read (deleted, or out of RLS) is simply absent.
 */
export async function fetchChangedTasks(
    taskIds: readonly string[],
    knownParents: KnownParents
): Promise<ChangedTask[]> {
    const rows: DatabaseChangedTask[] = [];
    for (
        let start = 0;
        start < taskIds.length;
        start += CHANGED_TASK_IDS_PER_REQUEST
    ) {
        const { data, error } = await supabase
            .from("tasks")
            .select(CHANGED_TASK_SELECT)
            .in(
                "id",
                taskIds.slice(start, start + CHANGED_TASK_IDS_PER_REQUEST)
            );
        if (error) throw error;
        rows.push(...((data ?? []) as unknown as DatabaseChangedTask[]));
    }
    if (rows.length === 0) return [];

    const parentIds = parentIdsMissingFromRows(rows);
    const known = parentIds.flatMap((id) => {
        const parent = knownParents.get(id);
        return parent ? [{ ...parent, id }] : [];
    });
    const extraParents = [
        ...known,
        ...(await fetchParentReferences(
            parentIds.filter((id) => !knownParents.has(id))
        )),
    ];
    const resolved = withResolvedParentKeys(rows, extraParents);
    return rows.map((row, index) => ({
        blocksTaskIds: (row.blocks ?? [])
            .filter((link) => link.kind === "blocks")
            .map((link) => link.target_task_id),
        position: row.position,
        task: mapDatabaseBoardTask(
            resolved[index]!,
            openBlockerIdsByTask(
                (row.blocked_by ?? [])
                    .filter((link) => link.kind === "blocks")
                    .map((link) => ({
                        ...link,
                        id: `${link.source_task_id}:${row.id}`,
                        target_task_id: row.id,
                    }))
            ).get(row.id)
        ),
    }));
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
    const rows = await fetchAllPages<DatabaseBoardTask>(() => {
        const query = supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("project_id", projectId);
        return options?.includeArchived ? query : query.is("archived_at", null);
    });
    return mapListTaskRows(rows.toSorted(byNewestFirst), { projectId });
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

    const rows = await fetchAllPages<DatabaseTeamTask>(() =>
        supabase
            .from("tasks")
            .select(TEAM_TASK_SELECT)
            .eq("project.team_id", teamId)
            .is("archived_at", null)
            .neq("task_type", "epic")
    );

    return rows
        .toSorted(byNewestFirst)
        .map((row) => mapDatabaseTeamTask(row, columns));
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
