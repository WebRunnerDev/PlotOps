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

/** Row of the blockers lookup: one `blocks` Task Link and its source's archive. */
export type DatabaseTaskBlockerLink = {
    id: string;
    source:
        | Array<{ archived_at: null | string }>
        | null
        | {
              archived_at: null | string;
          };
    source_task_id: string;
    target_task_id: string;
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
        archivedAt: row.archived_at ?? undefined,
        archivedBy: toTaskPerson(archivedBy),
        assignee: toTaskPerson(assignee),
        author: toTaskPerson(author),
        blockerIds: blockerIds.length > 0 ? [...blockerIds] : undefined,
        boardId: row.board_id,
        branchName: firstGitLink?.branchName,
        createdAt: row.created_at,
        deadline: row.deadline ?? undefined,
        epicColor: toEpicColor(row.epic_color),
        epicId: row.epic_id ?? undefined,
        estimate: isTaskEstimate(row.estimate) ? row.estimate : undefined,
        gitLinks: gitLinks.length > 0 ? gitLinks : undefined,
        hasOpenBlocker: blockerIds.length > 0,
        id: row.id,
        key: row.task_key,
        labelIds: labelIds.length > 0 ? labelIds : undefined,
        linkedCommitSha: row.linked_commit_sha ?? undefined,
        parentEpicId: firstParent(row)?.epic_id ?? undefined,
        parentId: row.parent_id ?? undefined,
        parentKey: firstParent(row)?.task_key ?? undefined,
        pr: firstGitLink?.pr,
        priority: toTaskPriority(row.priority),
        sprintId: row.sprint_id ?? undefined,
        sprintPosition: row.sprint_position ?? undefined,
        status: row.status,
        title: row.title,
        type: toTaskType(row.task_type),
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
 * Ids of the not archived blockers of each blocked Task — the same open
 * blocker the Kanban card showed when lists still embedded Task Links.
 */
export function openBlockerIdsByTask(
    rows: readonly DatabaseTaskBlockerLink[]
): Map<string, string[]> {
    const blockers = new Map<string, string[]>();
    for (const row of rows) {
        const source = Array.isArray(row.source) ? row.source[0] : row.source;
        if (source?.archived_at != undefined) continue;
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
