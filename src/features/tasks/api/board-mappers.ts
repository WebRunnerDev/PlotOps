import type {
    EpicColor,
    ProjectEpic,
    Task,
    TaskDetails,
    TaskGitLink,
    TaskLinkPeer,
    TaskPriority,
    TaskPullRequest,
    TaskType,
    TeamTask,
} from "@/entities/task";

import { isTaskEstimate } from "@/entities/task";
import { formatProfileDisplayName } from "@/features/auth";

/**
 * Row of `BOARD_TASK_SELECT` (#426): the `tasks` columns lists read, plus
 * people, Labels and Git links. No `description`, no Task Link embeds.
 */
export type DatabaseBoardTask = DatabaseBoardTaskColumns & {
    archived_by_profile: DatabaseProfile | DatabaseProfile[] | null;
    assignee: DatabaseProfile | DatabaseProfile[] | null;
    author: DatabaseProfile | DatabaseProfile[] | null;
    git_links?: DatabaseTaskGitLink[] | null;
    /** Resolved client-side by `withResolvedParentKeys`, not selected. */
    parent?: Array<DatabaseParentReference> | DatabaseParentReference | null;
    task_labels: Array<{ label_id: string }> | null;
};

/**
 * The `tasks` columns of a list row — what a Realtime `tasks` payload
 * carries too (#427).
 */
export type DatabaseBoardTaskColumns = {
    archived_at: null | string;
    archived_by: null | string;
    assignee_id: null | string;
    author_id: null | string;
    board_id: string;
    created_at: string;
    deadline: null | string;
    epic_color?: null | string;
    epic_id?: null | string;
    estimate: null | number;
    id: string;
    linked_commit_sha: null | string;
    parent_id?: null | string;
    position: number;
    priority: null | string;
    project_id: string;
    sprint_id: null | string;
    sprint_position: null | number;
    status: string;
    task_key: string;
    task_type: string;
    title: string;
};

/** Parent Task fields resolved client-side for Subtask badges / Epic inheritance. */
export type DatabaseParentReference = {
    epic_id?: null | string;
    task_key: string;
};

export type DatabaseProfile = {
    avatar_url: null | string;
    first_name: null | string;
    id: string;
    last_name: null | string;
    username: null | string;
};

/** Row of RPC `project_epics`. */
export type DatabaseProjectEpic = {
    archived_at: null | string;
    board_id: string;
    created_at: string;
    done_count: number;
    epic_color: null | string;
    id: string;
    is_done: boolean;
    points_done: number;
    points_total: number;
    status: string;
    task_count: number;
    task_key: string;
    title: string;
    unestimated_count: number;
};

/**
 * Row of the blockers lookup: one `blocks` Task Link, its source's archive
 * and whether the source sits in a Done column.
 */
export type DatabaseTaskBlockerLink = {
    id: string;
    source: Array<DatabaseTaskBlockerSource> | DatabaseTaskBlockerSource | null;
    source_task_id: string;
    target_task_id: string;
};

/** A Task's own column, embedded through `tasks_board_column_fkey`. */
export type DatabaseTaskColumnDone = {
    column?: Array<{ is_done: boolean }> | null | { is_done: boolean };
};

/** Row of `TASK_DETAILS_SELECT`: what only the drawer reads. */
export type DatabaseTaskDetails = {
    description: null | string;
    id: string;
    incoming_links?: DatabaseTaskLinkEmbed[] | null;
    outgoing_links?: DatabaseTaskLinkEmbed[] | null;
};

/** Embedded `task_git_links` row. */
export type DatabaseTaskGitLink = {
    branch_name: null | string;
    created_at?: string;
    id: string;
    pr_number: null | number;
    pr_state: null | string;
    pr_url: null | string;
    repository_id: string;
};

export type DatabaseTaskLinkEmbed = {
    id: string;
    kind: string;
    source?: DatabaseTaskLinkPeer | DatabaseTaskLinkPeer[] | null;
    target?: DatabaseTaskLinkPeer | DatabaseTaskLinkPeer[] | null;
};

export type DatabaseTaskLinkPeer = {
    archived_at?: null | string;
    board_id?: string;
    id: string;
    status?: string;
    task_key: string;
    title: string;
};

/** Row of the Team Tasks select — a Task with its Project and Board names. */
export type DatabaseTeamTask = {
    assignee: DatabaseProfile | DatabaseProfile[] | null;
    board: Array<{ name: string }> | null | { name: string };
    board_id: string;
    created_at: string;
    deadline: null | string;
    id: string;
    priority: null | string;
    project: Array<{ name: string }> | null | { name: string };
    project_id: string;
    status: string;
    task_key: string;
    task_type: string;
    title: string;
};

/** Column lookup for Team Tasks — column ids are only unique per Board. */
export type TeamTaskColumn = {
    boardId: string;
    id: string;
    isDone: boolean;
    name: string;
};

type DatabaseTaskBlockerSource = DatabaseTaskColumnDone & {
    archived_at: null | string;
};

const TASK_PRIORITIES = new Set<string>(["high", "low", "medium", "urgent"]);

const TASK_TYPES = new Set<string>(["bug", "epic", "story", "task"]);

const EPIC_COLORS = new Set<string>([
    "blue",
    "gray",
    "green",
    "orange",
    "pink",
    "purple",
    "red",
    "teal",
    "yellow",
]);

export function toEpicColor(
    value: null | string | undefined
): EpicColor | undefined {
    if (!value || !EPIC_COLORS.has(value)) return undefined;
    return value as EpicColor;
}

function toTaskType(value: null | string): TaskType {
    if (!value || !TASK_TYPES.has(value)) return "task";
    return value as TaskType;
}

const PR_STATES = new Set<string>(["closed", "merged", "open"]);

/** How a payload column is checked, from its type in the row. */
type TaskColumnType<Value> = [Value] extends [string]
    ? "text"
    : [Value] extends [number]
      ? "number"
      : [Value] extends [null | string | undefined]
        ? "nullable text"
        : [Value] extends [null | number | undefined]
          ? "nullable number"
          : never;

/**
 * Every column of {@link DatabaseBoardTaskColumns} and the type a payload
 * value of it must have: the type makes a column added there show up here.
 * Optional columns must still be present (as `null`).
 */
const TASK_COLUMN_TYPES: {
    readonly [Column in keyof DatabaseBoardTaskColumns]-?: TaskColumnType<
        DatabaseBoardTaskColumns[Column]
    >;
} = {
    archived_at: "nullable text",
    archived_by: "nullable text",
    assignee_id: "nullable text",
    author_id: "nullable text",
    board_id: "text",
    created_at: "text",
    deadline: "nullable text",
    epic_color: "nullable text",
    epic_id: "nullable text",
    estimate: "nullable number",
    id: "text",
    linked_commit_sha: "nullable text",
    parent_id: "nullable text",
    position: "number",
    priority: "nullable text",
    project_id: "text",
    sprint_id: "nullable text",
    sprint_position: "nullable number",
    status: "text",
    task_key: "text",
    task_type: "text",
    title: "text",
};

/** The Task's column is a Done column. An unread column counts as open. */
export function inDoneColumn(row: DatabaseTaskColumnDone): boolean {
    const column = Array.isArray(row.column) ? row.column[0] : row.column;
    return column?.is_done === true;
}

/**
 * List row → {@link Task}. `blockerIds` come from the blockers lookup
 * (`openBlockerIdsByTask`), since the row selects no Task Links.
 */
export function mapDatabaseBoardTask(
    row: DatabaseBoardTask,
    blockerIds: readonly string[] = []
): Task {
    const labelIds = row.task_labels?.map((item) => item.label_id) ?? [];
    const gitLinks = toGitLinks(row.git_links);
    const firstGitLink = gitLinks[0];
    const assignee = Array.isArray(row.assignee)
        ? row.assignee[0]
        : row.assignee;
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    const archivedBy = Array.isArray(row.archived_by_profile)
        ? row.archived_by_profile[0]
        : row.archived_by_profile;

    return {
        ...taskColumnFields(row),
        archivedBy: toTaskPerson(archivedBy),
        assignee: toTaskPerson(assignee),
        author: toTaskPerson(author),
        blockerIds: blockerIds.length > 0 ? [...blockerIds] : undefined,
        branchName: firstGitLink?.branchName,
        gitLinks: gitLinks.length > 0 ? gitLinks : undefined,
        hasOpenBlocker: blockerIds.length > 0,
        labelIds: labelIds.length > 0 ? labelIds : undefined,
        parentEpicId: firstParent(row)?.epic_id ?? undefined,
        parentKey: firstParent(row)?.task_key ?? undefined,
        pr: firstGitLink?.pr,
    };
}

export function mapDatabaseProjectEpic(row: DatabaseProjectEpic): ProjectEpic {
    return {
        archivedAt: row.archived_at ?? undefined,
        boardId: row.board_id,
        color: toEpicColor(row.epic_color),
        doneCount: row.done_count,
        id: row.id,
        isDone: row.is_done,
        key: row.task_key,
        pointsDone: row.points_done,
        pointsTotal: row.points_total,
        status: row.status,
        taskCount: row.task_count,
        title: row.title,
        unestimatedCount: row.unestimated_count,
    };
}

/** Drawer row → {@link TaskDetails}: the Description and Task Link peers. */
export function mapDatabaseTaskDetails(row: DatabaseTaskDetails): TaskDetails {
    return {
        description: row.description ?? undefined,
        id: row.id,
        relatedTasks: toRelatedTasks(row),
    };
}

/**
 * Team Tasks row. A status with no matching column (deleted mid-flight) keeps
 * the raw id as its name and never counts as Done.
 */
export function mapDatabaseTeamTask(
    row: DatabaseTeamTask,
    columns: ReadonlyMap<string, TeamTaskColumn>
): TeamTask {
    const assignee = Array.isArray(row.assignee)
        ? row.assignee[0]
        : row.assignee;
    const board = Array.isArray(row.board) ? row.board[0] : row.board;
    const project = Array.isArray(row.project) ? row.project[0] : row.project;
    const column = columns.get(teamTaskColumnKey(row.board_id, row.status));

    return {
        assignee: toTaskPerson(assignee),
        boardId: row.board_id,
        boardName: board?.name ?? "",
        createdAt: row.created_at,
        deadline: row.deadline ?? undefined,
        id: row.id,
        isDone: column?.isDone === true,
        key: row.task_key,
        priority: toTaskPriority(row.priority),
        projectId: row.project_id,
        projectName: project?.name ?? "",
        status: row.status,
        statusName: column?.name ?? row.status,
        title: row.title,
        type: toTaskType(row.task_type),
    };
}

/**
 * Ids of the open blockers of each blocked Task: not archived and not in a
 * Done column, as `has_open_blocker` counts them (BUG-299).
 */
export function openBlockerIdsByTask(
    rows: readonly Pick<
        DatabaseTaskBlockerLink,
        "source" | "source_task_id" | "target_task_id"
    >[]
): Map<string, string[]> {
    const blockers = new Map<string, string[]>();
    for (const row of rows) {
        const source = Array.isArray(row.source) ? row.source[0] : row.source;
        if (source?.archived_at != undefined) continue;
        if (source && inDoneColumn(source)) continue;
        const ids = blockers.get(row.target_task_id) ?? [];
        if (!ids.includes(row.source_task_id)) ids.push(row.source_task_id);
        blockers.set(row.target_task_id, ids);
    }
    return blockers;
}

export function parentIdsMissingFromRows(
    rows: readonly DatabaseBoardTask[]
): string[] {
    const present = new Set(rows.map((row) => row.id));
    const missing = new Set<string>();
    for (const row of rows) {
        if (row.parent_id && !present.has(row.parent_id)) {
            missing.add(row.parent_id);
        }
    }
    return [...missing];
}

/**
 * The `tasks` columns of a Realtime payload (#427), and no other (such as
 * `description`), or `undefined` when one is missing or of another type:
 * over Realtime's payload limit a record keeps only values of at most 64
 * bytes, so a long title can be absent.
 */
export function parseTaskColumns(
    record: Readonly<Record<string, unknown>> | undefined
): DatabaseBoardTaskColumns | undefined {
    if (!record) return undefined;
    const columns: Record<string, unknown> = {};
    for (const [column, type] of Object.entries(TASK_COLUMN_TYPES)) {
        const value = record[column];
        if (!isTaskColumnValue(value, type)) return undefined;
        columns[column] = value;
    }
    return columns as DatabaseBoardTaskColumns;
}

/**
 * A `task_git_links` row of a Realtime payload (#427), or `undefined` when
 * it lacks a column the Board reads.
 */
export function parseTaskGitLinkRow(
    record: Readonly<Record<string, unknown>> | undefined
): (DatabaseTaskGitLink & { task_id: string }) | undefined {
    if (!record) return undefined;
    const { id, repository_id: repositoryId, task_id: taskId } = record;
    if (
        typeof id !== "string" ||
        typeof repositoryId !== "string" ||
        typeof taskId !== "string"
    ) {
        return undefined;
    }
    for (const key of ["branch_name", "pr_state", "pr_url"] as const) {
        const value = record[key];
        if (value !== null && typeof value !== "string") return undefined;
    }
    if (record.pr_number !== null && typeof record.pr_number !== "number") {
        return undefined;
    }
    return record as DatabaseTaskGitLink & { task_id: string };
}

export function sortTasksByPosition(
    tasks: Task[],
    positions: Map<string, number>
) {
    return [...tasks].toSorted(
        (left, right) =>
            (positions.get(left.id) ?? 0) - (positions.get(right.id) ?? 0)
    );
}

export function teamTaskColumnKey(boardId: string, columnId: string): string {
    return `${boardId}:${columnId}`;
}

/** `task` without the Git link `linkId`; the same object when it has none. */
export function withoutTaskGitLink(task: Task, linkId: string): Task {
    const current = task.gitLinks ?? [];
    if (!current.some((item) => item.id === linkId)) return task;
    return withGitLinks(
        task,
        current.filter((item) => item.id !== linkId)
    );
}

export function withResolvedParentKeys(
    rows: readonly DatabaseBoardTask[],
    extraParents: Array<{
        epic_id?: null | string;
        id: string;
        task_key: string;
    }> = []
): DatabaseBoardTask[] {
    const parents = new Map<string, DatabaseParentReference>(
        rows.map((row) => [
            row.id,
            { epic_id: row.epic_id ?? null, task_key: row.task_key },
        ])
    );
    for (const parent of extraParents) {
        parents.set(parent.id, {
            epic_id: parent.epic_id ?? null,
            task_key: parent.task_key,
        });
    }
    return rows.map((row) => {
        const parent = row.parent_id ? parents.get(row.parent_id) : undefined;
        return {
            ...row,
            parent: parent ?? null,
        };
    });
}

/**
 * `task` with its `tasks` columns taken from `row` (a Realtime payload,
 * #427). People, Labels, Git links, blockers and the Parent reference stay
 * as they were: the payload carries none of them. A timestamp naming the
 * same instant keeps its old text, since Realtime and PostgREST may write
 * one instant differently.
 */
export function withTaskColumns(
    task: Task,
    row: DatabaseBoardTaskColumns
): Task {
    const columns = taskColumnFields(row);
    if (sameInstant(task.createdAt, columns.createdAt)) {
        columns.createdAt = task.createdAt;
    }
    if (sameInstant(task.archivedAt, columns.archivedAt)) {
        columns.archivedAt = task.archivedAt;
    }
    return { ...task, ...columns };
}

/** `task` with one Git link added (newest last) or replaced in place. */
export function withTaskGitLink(task: Task, row: DatabaseTaskGitLink): Task {
    const [link] = toGitLinks([row]);
    if (!link) return task;
    const current = task.gitLinks ?? [];
    const index = current.findIndex((item) => item.id === link.id);
    const gitLinks =
        index === -1
            ? [...current, link]
            : current.map((item, at) => (at === index ? link : item));
    return withGitLinks(task, gitLinks);
}

function firstParent(
    row: DatabaseBoardTask
): DatabaseParentReference | undefined {
    const parent = Array.isArray(row.parent) ? row.parent[0] : row.parent;
    return parent ?? undefined;
}

function firstPeer(
    value: DatabaseTaskLinkPeer | DatabaseTaskLinkPeer[] | null | undefined
): DatabaseTaskLinkPeer | undefined {
    if (!value) return undefined;
    return Array.isArray(value) ? value[0] : value;
}

function isTaskColumnValue(
    value: unknown,
    type: (typeof TASK_COLUMN_TYPES)[keyof DatabaseBoardTaskColumns]
): boolean {
    switch (type) {
        case "nullable number": {
            return value === null || typeof value === "number";
        }
        case "nullable text": {
            return value === null || typeof value === "string";
        }
        case "number": {
            return typeof value === "number";
        }
        case "text": {
            return typeof value === "string";
        }
    }
}

function sameInstant(
    left: string | undefined,
    right: string | undefined
): boolean {
    if (left === right) return true;
    if (left === undefined || right === undefined) return false;
    const leftTime = Date.parse(left);
    return !Number.isNaN(leftTime) && leftTime === Date.parse(right);
}

/** The {@link Task} fields that come straight from `tasks` columns. */
function taskColumnFields(row: DatabaseBoardTaskColumns) {
    return {
        archivedAt: row.archived_at ?? undefined,
        boardId: row.board_id,
        createdAt: row.created_at,
        deadline: row.deadline ?? undefined,
        epicColor: toEpicColor(row.epic_color),
        epicId: row.epic_id ?? undefined,
        estimate: isTaskEstimate(row.estimate) ? row.estimate : undefined,
        id: row.id,
        key: row.task_key,
        linkedCommitSha: row.linked_commit_sha ?? undefined,
        parentId: row.parent_id ?? undefined,
        priority: toTaskPriority(row.priority),
        sprintId: row.sprint_id ?? undefined,
        sprintPosition: row.sprint_position ?? undefined,
        status: row.status,
        title: row.title,
        type: toTaskType(row.task_type),
    };
}

function toGitLinks(
    rows: DatabaseTaskGitLink[] | null | undefined
): TaskGitLink[] {
    return (rows ?? [])
        .toSorted(
            (a, b) =>
                Date.parse(a.created_at ?? "") -
                    Date.parse(b.created_at ?? "") ||
                a.repository_id.localeCompare(b.repository_id) ||
                a.id.localeCompare(b.id)
        )
        .map((row) => ({
            branchName: row.branch_name ?? undefined,
            id: row.id,
            pr: toPullRequest(row),
            repositoryId: row.repository_id,
        }));
}

function toPullRequest(row: DatabaseTaskGitLink): TaskPullRequest | undefined {
    if (row.pr_number == undefined || !row.pr_state || !row.pr_url)
        return undefined;
    if (!PR_STATES.has(row.pr_state)) return undefined;
    return {
        number: row.pr_number,
        state: row.pr_state as TaskPullRequest["state"],
        url: row.pr_url,
    };
}

function toRelatedPeer(
    link: DatabaseTaskLinkEmbed,
    other: DatabaseTaskLinkPeer | undefined,
    direction: "incoming" | "outgoing"
): TaskLinkPeer | undefined {
    if ((link.kind !== "relates_to" && link.kind !== "blocks") || !other) {
        return undefined;
    }
    return {
        direction,
        id: link.id,
        kind: link.kind,
        otherBoardId: other.board_id ?? "",
        otherId: other.id,
        otherKey: other.task_key,
        otherStatus: other.status ?? "",
        otherTitle: other.title,
    };
}

function toRelatedTasks(row: DatabaseTaskDetails): TaskLinkPeer[] | undefined {
    const peers: TaskLinkPeer[] = [];
    for (const link of row.outgoing_links ?? []) {
        const peer = toRelatedPeer(link, firstPeer(link.target), "outgoing");
        if (peer) peers.push(peer);
    }
    for (const link of row.incoming_links ?? []) {
        const peer = toRelatedPeer(link, firstPeer(link.source), "incoming");
        if (peer) peers.push(peer);
    }
    return peers.length > 0 ? peers : undefined;
}

function toTaskPerson(profile: DatabaseProfile | null | undefined) {
    if (!profile) return;
    const name = formatProfileDisplayName(profile);
    if (!name) return;
    return {
        avatarUrl: profile.avatar_url ?? undefined,
        id: profile.id,
        name,
    };
}

function toTaskPriority(value: null | string): TaskPriority | undefined {
    if (!value || !TASK_PRIORITIES.has(value)) return undefined;
    return value as TaskPriority;
}

function withGitLinks(task: Task, gitLinks: TaskGitLink[]): Task {
    const [first] = gitLinks;
    return {
        ...task,
        branchName: first?.branchName,
        gitLinks: gitLinks.length > 0 ? gitLinks : undefined,
        pr: first?.pr,
    };
}
