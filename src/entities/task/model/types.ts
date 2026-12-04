import type { TaskEstimate } from "./task-estimate";

/** Board Tasks query cache: active Tasks of one Board plus their positions. */
export type BoardTasksCache = {
    taskPositions: Map<string, number>;
    tasks: Task[];
};

/** Epic badge palette (mirrors `tasks_epic_color_known`). */
export type EpicColor =
    | "blue"
    | "gray"
    | "green"
    | "orange"
    | "pink"
    | "purple"
    | "red"
    | "teal"
    | "yellow";

/** An Epic with rollup progress over its (non-archived) Tasks — see `project_epics`. */
export type ProjectEpic = {
    archivedAt?: string;
    boardId: string;
    color?: EpicColor;
    doneCount: number;
    id: string;
    /** Epic itself sits in its Board's Done column. */
    isDone: boolean;
    key: string;
    pointsDone: number;
    pointsTotal: number;
    status: TaskStatus;
    taskCount: number;
    title: string;
    unestimatedCount: number;
};

/**
 * A Task as Board and Project lists hold it (#426): `tasks` columns plus the
 * Assignee / Author / Archived-by people, Labels, Git links and open blockers.
 * No Description and no Task Link peers: the drawer loads those by id
 * ({@link TaskDetails}). Realtime cache patches (#427) build on this shape.
 */
export type Task = {
    archivedAt?: string;
    archivedBy?: TaskAssignee;
    assignee?: TaskAssignee;
    author?: TaskAssignee;
    /**
     * Not archived Tasks with a `blocks` Task Link to this one: the Done gate
     * and the palette's blocker jumps read them. Absent ⇒ none.
     */
    blockerIds?: string[];
    boardId: string;
    /** Single-repo view of `gitLinks[0].branchName`. */
    branchName?: string;
    /** ISO timestamp when the Task was created. */
    createdAt: string;
    /** ISO calendar date `YYYY-MM-DD`. */
    deadline?: string;
    /** Badge colour; set only on Epics. */
    epicColor?: EpicColor;
    /**
     * Epic this root Task belongs to (same Project, any Board).
     * Never set on Epics or Subtasks — Subtasks inherit via {@link parentEpicId}.
     */
    epicId?: string;
    /**
     * Optional Fibonacci story points (1,2,3,5,8,13,21).
     * Absent / undefined = unestimated.
     */
    estimate?: TaskEstimate;
    /** Git links (`task_git_links`), any number per Repository, oldest first. */
    gitLinks?: TaskGitLink[];
    /** True when an open `blocks` Task Link targets this Task. */
    hasOpenBlocker?: boolean;
    id: string;
    /** Human-readable key, e.g. TASK-1, BUG-5, STORY-12, EPIC-3. Set by DB trigger on insert. */
    key: string;
    labelIds?: string[];
    /** Manually linked commit SHA (optional; smart commits also match by message). */
    linkedCommitSha?: string;
    /** Parent Task's Epic (read-only); set on Subtasks whose Parent is in an Epic. */
    parentEpicId?: string;
    /** Present when this Task is a Subtask of a Parent Task in the same Project. */
    parentId?: string;
    /** Parent Task key for card/drawer badge; set when parentId is set. */
    parentKey?: string;
    /** Single-repo view of `gitLinks[0].pr`. */
    pr?: TaskPullRequest;
    priority?: TaskPriority;
    /** Board Sprint membership; absent ⇒ Backlog. */
    sprintId?: string;
    /** Order within the Sprint section or Backlog. */
    sprintPosition?: number;
    status: TaskStatus;
    title: string;
    type: TaskType;
};

export type TaskActivityChange = {
    field: TaskActivityField;
    from: unknown;
    to: unknown;
};

export type TaskActivityEvent = {
    action: string;
    createdAt: string;
    id: string;
    metadata: TaskActivityMetadata;
    taskId: string;
    user?: TaskAssignee;
};

/** Fields included in the task activity feed (see SPEC — Task activity feed). */
export type TaskActivityField =
    | "archived"
    | "assignee"
    | "board"
    | "branch"
    | "deadline"
    | "description"
    | "epic"
    | "estimate"
    | "labels"
    | "parent"
    | "pr"
    | "priority"
    | "status"
    | "subtask"
    | "task_link"
    | "title"
    | "type";

export type TaskActivityMetadata = {
    /** Task key the webhook / backfill matched when it auto-linked (ADR 0035). */
    autoLinkKey?: string;
    changes: TaskActivityChange[];
    /** Set by Edge Function `github-webhook` for system-authored events. */
    source?: "github_webhook";
};

export type TaskAssignee = {
    avatarUrl?: string;
    id: string;
    name: string;
};

export type TaskComment = {
    author?: TaskAssignee;
    body: string;
    createdAt: string;
    id: string;
    /** Thread root id when this Comment is a reply; null/undefined for roots. */
    parentId?: null | string;
    taskId: string;
    updatedAt: string;
};

/**
 * What only the Task drawer reads, loaded by Task id (#426): the Description
 * and the Task Link peers. Lists never carry them.
 */
export type TaskDetails = {
    description?: string;
    id: string;
    /** Task Link peers, outgoing first. */
    relatedTasks?: TaskLinkPeer[];
};

/** A Task's branch / PR in one Repository (`task_git_links`, ADR 0036). */
export type TaskGitLink = {
    branchName?: string;
    /** `task_git_links.id` — a Task may hold several per Repository. */
    id: string;
    pr?: TaskPullRequest;
    repositoryId: string;
};

/** A Task found by its key (`tasks.task_key`), archived or not. */
export type TaskKeyMatch = {
    archivedAt?: string;
    boardId: string;
    id: string;
    key: string;
};

export type TaskLinkKind = "blocks" | "relates_to";

export type TaskLinkPeer = {
    direction: "incoming" | "outgoing";
    id: string;
    kind: TaskLinkKind;
    otherBoardId: string;
    otherId: string;
    otherKey: string;
    otherStatus: TaskStatus;
    otherTitle: string;
};

export type TaskPriority = "high" | "low" | "medium" | "urgent";

export type TaskPullRequest = {
    number: number;
    state: "closed" | "merged" | "open";
    url: string;
};

export type TaskStatus = string;

/**
 * Jira-like hierarchy: `epic` (level 1) groups `story` / `task` / `bug` (level 0);
 * Subtasks are any level-0 type with a Parent Task.
 */
export type TaskType = "bug" | "epic" | "story" | "task";

/**
 * Lean Task row for Team Tasks — the cross-Project list of one Team.
 * Carries its Project / Board / column names so the list needs no per-Board reads.
 */
export type TeamTask = {
    assignee?: TaskAssignee;
    boardId: string;
    boardName: string;
    /** ISO timestamp when the Task was created. */
    createdAt: string;
    /** ISO calendar date `YYYY-MM-DD`. */
    deadline?: string;
    id: string;
    /** The Task sits in its Board's Done column (`board_columns.is_done`). */
    isDone: boolean;
    key: string;
    priority?: TaskPriority;
    projectId: string;
    projectName: string;
    status: TaskStatus;
    /** Name of the Task's column on its own Board. */
    statusName: string;
    title: string;
    type: TaskType;
};
