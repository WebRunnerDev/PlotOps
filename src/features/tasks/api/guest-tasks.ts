import type {
    Task,
    TaskDetails,
    TaskLinkPeer,
    TaskPriority,
    TaskType,
} from "@/entities/task";
import type {
    GuestGitLink,
    GuestPerson,
    GuestSandbox,
    GuestTask,
} from "@/features/guest-mode";
import type { StakePersonIds } from "@/features/notifications";
import type { TaskRecordPatch } from "@/features/tasks/api/tasks-api";
import type { TasksProvider } from "@/features/tasks/api/tasks-provider";

import { isTaskEstimate } from "@/entities/task";
import { shouldAutoAssignToCreator } from "@/features/boards";
import {
    getGuestSandbox,
    GUEST_SEED_ACTOR_ID,
    guestGitLinkId,
    updateGuestSandbox,
} from "@/features/guest-mode";
import { applyGuestStakeWatchEnrollment } from "@/features/notifications";
import { sortTasksByPosition } from "@/features/tasks/api/board-mappers";
import {
    applyEpicRules,
    type EpicRuleTask,
    summarizeProjectEpics,
} from "@/features/tasks/lib/epic-rules";
import {
    assertParentArchiveLegal,
    assertParentDeleteLegal,
    assertParentLinkLegal,
    assertTaskDoneLegal,
    assertTaskLinkLegal,
    hasOpenBlocker,
    PARENT_LINK_ERROR,
    type ParentGateTask,
    type TaskLinkEdge,
    type TaskLinkKind,
} from "@/features/tasks/lib/task-structure";
import {
    DEFAULT_TASK_PRIORITY,
    TASK_TITLE_MAX_LENGTH,
} from "@/features/tasks/model/constants";
import { resolveRestoreSubtaskSprintId } from "@/features/tasks/model/resolve-restore-subtask-sprint";
import { resolveRestoreTaskStatus } from "@/features/tasks/model/resolve-restore-task-status";

const ACTOR: GuestPerson = {
    id: GUEST_SEED_ACTOR_ID,
    name: "Demo Guest",
};

function appendParentActivity(
    sandbox: { activity: GuestSandbox["activity"] },
    input: {
        field: "parent" | "subtask";
        from: null | { key: string };
        projectId: string;
        taskId: string;
        to: null | { key: string };
    }
) {
    sandbox.activity.push({
        action: "updated",
        createdAt: new Date().toISOString(),
        id: crypto.randomUUID(),
        metadata: {
            changes: [
                {
                    field: input.field,
                    from: input.from,
                    to: input.to,
                },
            ],
        },
        projectId: input.projectId,
        taskId: input.taskId,
        user: ACTOR,
    });
}

function appendTaskLinkActivity(
    sandbox: { activity: GuestSandbox["activity"] },
    input: {
        from: null | { key: string; kind: TaskLinkKind };
        projectId: string;
        taskId: string;
        to: null | { key: string; kind: TaskLinkKind };
    }
) {
    sandbox.activity.push({
        action: "updated",
        createdAt: new Date().toISOString(),
        id: crypto.randomUUID(),
        metadata: {
            changes: [
                {
                    field: "task_link",
                    from: input.from,
                    to: input.to,
                },
            ],
        },
        projectId: input.projectId,
        taskId: input.taskId,
        user: ACTOR,
    });
}

/**
 * Mirror `update_task_details` (ADR 0036): Git fields write the Git link
 * `git_link_id` — an id the Task does not hold adds one with that id. Without
 * an id, the single Git link in `repository_id` (optional while the Project
 * has exactly one Repository). A link left with neither branch nor PR is
 * removed.
 */
function applyGitLinkPatch(
    sandbox: GuestSandbox,
    task: GuestTask,
    patch: TaskRecordPatch
): void {
    const touchesBranch = patch.branch_name !== undefined;
    const touchesPr =
        patch.pr_number !== undefined ||
        patch.pr_state !== undefined ||
        patch.pr_url !== undefined;
    if (!touchesBranch && !touchesPr) return;

    const links = task.gitLinks ?? [];
    let current = patch.git_link_id
        ? links.find((link) => link.id === patch.git_link_id)
        : undefined;
    if (
        current &&
        patch.repository_id &&
        patch.repository_id !== current.repositoryId
    ) {
        throw new Error("Git link belongs to another Repository");
    }

    const repositories =
        sandbox.projects.find((project) => project.id === task.projectId)
            ?.repositories ?? [];
    let repositoryId = current?.repositoryId ?? patch.repository_id;
    if (!repositoryId) {
        if (repositories.length !== 1) {
            throw new Error(
                `repository_id is required when the Project has ${repositories.length} Repositories`
            );
        }
        repositoryId = repositories[0]!.id;
    } else if (!repositories.some((repo) => repo.id === repositoryId)) {
        throw new Error("Repository not found in this Project");
    }

    if (!patch.git_link_id) {
        const inRepository = links.filter(
            (link) => link.repositoryId === repositoryId
        );
        if (inRepository.length > 1) {
            throw new Error(
                `git_link_id is required when the Task has ${inRepository.length} Git links in this Repository`
            );
        }
        current = inRepository[0];
    }

    const branchName = touchesBranch
        ? patch.branch_name?.trim() || undefined
        : current?.branchName;
    let pr = current?.pr;
    if (touchesPr) {
        pr =
            patch.pr_number != undefined &&
            patch.pr_url != undefined &&
            (patch.pr_state === "open" ||
                patch.pr_state === "closed" ||
                patch.pr_state === "merged")
                ? {
                      number: patch.pr_number,
                      state: patch.pr_state,
                      url: patch.pr_url,
                  }
                : undefined;
    }

    const others = links.filter((link) => link !== current);
    if (!branchName && !pr) {
        if (others.length > 0) task.gitLinks = others;
        else delete task.gitLinks;
        return;
    }
    // Same uniqueness as `task_git_links`: one row per PR, one branch-only
    // row per branch, per Task × Repository.
    const duplicate = others.some(
        (link) =>
            link.repositoryId === repositoryId &&
            (pr
                ? link.pr?.number === pr.number
                : !link.pr && link.branchName === branchName)
    );
    if (duplicate) {
        throw new Error("This branch or PR is already linked to the Task");
    }
    const next: GuestGitLink = {
        id: current?.id ?? patch.git_link_id ?? crypto.randomUUID(),
        repositoryId,
    };
    if (branchName) next.branchName = branchName;
    if (pr) next.pr = pr;
    task.gitLinks = current
        ? links.map((link) => (link === current ? next : link))
        : [...links, next];
}

function applyPatch(
    sandbox: GuestSandbox,
    task: GuestTask,
    patch: TaskRecordPatch
): void {
    if (patch.title !== undefined) {
        task.title = normalizeTaskTitle(patch.title);
    }
    if (patch.description !== undefined) {
        task.description = patch.description ?? undefined;
    }
    if (patch.priority !== undefined) {
        task.priority = (patch.priority as null | TaskPriority) ?? undefined;
    }
    if (patch.estimate !== undefined) {
        if (patch.estimate === null) {
            task.estimate = undefined;
        } else if (isTaskEstimate(patch.estimate)) {
            task.estimate = patch.estimate;
        } else {
            throw new Error("Estimate must be a Fibonacci story point");
        }
    }
    if (patch.deadline !== undefined) {
        task.deadline = patch.deadline ?? undefined;
    }
    applyGitLinkPatch(sandbox, task, patch);
    if (patch.linked_commit_sha !== undefined) {
        task.linkedCommitSha = patch.linked_commit_sha ?? undefined;
    }
    if (patch.status !== undefined) {
        task.status = patch.status;
    }
    if (patch.task_type !== undefined) {
        task.type = patch.task_type;
    }
    if (patch.epic_id !== undefined) {
        task.epicId = patch.epic_id ?? undefined;
    }
    if (patch.epic_color !== undefined) {
        task.epicColor = patch.epic_color ?? undefined;
    }
    if (patch.position !== undefined) {
        task.position = patch.position;
    }
    if (patch.board_id !== undefined) {
        task.boardId = patch.board_id;
    }
    if (patch.assignee_id !== undefined) {
        task.assignee =
            patch.assignee_id === null
                ? undefined
                : patch.assignee_id === ACTOR.id
                  ? ACTOR
                  : { id: patch.assignee_id, name: "Member" };
    }
    if (patch.author_id !== undefined) {
        task.author =
            patch.author_id === null
                ? undefined
                : patch.author_id === ACTOR.id
                  ? ACTOR
                  : { id: patch.author_id, name: "Member" };
    }
}

function applyPatchWithWatchEnrollment(
    sandbox: GuestSandbox,
    task: GuestTask,
    patch: TaskRecordPatch
): void {
    const previous = stakeIdsFromTask(task);
    applyPatch(sandbox, task, patch);
    const next = stakeIdsFromTask(task);
    if (
        previous.authorId === next.authorId &&
        previous.assigneeId === next.assigneeId
    ) {
        return;
    }
    applyGuestStakeWatchEnrollment({
        next,
        previous,
        sandbox,
        taskId: task.id,
    });
}

function assertDoneMoveLegal(
    sandbox: GuestSandbox,
    taskId: string,
    nextStatus: string,
    boardId: string
): void {
    const board = sandbox.boards.find((item) => item.id === boardId);
    const isDoneColumn =
        board?.columns.some(
            (column) => column.id === nextStatus && column.isDone
        ) === true;
    if (!isDoneColumn) return;
    assertTaskDoneLegal(
        taskId,
        parentGateTasks(sandbox),
        taskLinkEdges(sandbox)
    );
}

/**
 * Mirror `assert_task_epic_rules` on a mutated (or new) sandbox Task.
 * Guest is always the Team owner, so Manager-only conversions are allowed.
 */
function enforceEpicRules(
    sandbox: GuestSandbox,
    task: GuestTask,
    /** Row before the write; omit for inserts. */
    before?: EpicRuleTask
): void {
    const next = applyEpicRules(
        before,
        toEpicRuleTask(task),
        sandbox.tasks.map((item) => toEpicRuleTask(item)),
        { canManage: true }
    );
    if (next.epicId === undefined) delete task.epicId;
    else task.epicId = next.epicId;
    if (next.epicColor === undefined) delete task.epicColor;
    else task.epicColor = next.epicColor;
    if (next.estimate === undefined) delete task.estimate;
}

function enrollWatchersOnCreate(sandbox: GuestSandbox, task: GuestTask): void {
    applyGuestStakeWatchEnrollment({
        next: stakeIdsFromTask(task),
        previous: { assigneeId: null, authorId: null },
        sandbox,
        taskId: task.id,
    });
}

function findTaskOrThrow(tasks: GuestTask[], taskId: string): GuestTask {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) {
        throw new Error("Task not found");
    }
    return task;
}

function firstColumnId(board: {
    columns: Array<{ id: string; position: number }>;
}) {
    const ordered = [...board.columns].toSorted(
        (left, right) => left.position - right.position
    );
    const column = ordered[0];
    if (!column) {
        throw new Error("Board has no columns");
    }
    return column.id;
}

function guestCreateAssignee(board: {
    autoAssignToCreator?: boolean;
}): GuestPerson | undefined {
    return shouldAutoAssignToCreator({
        autoAssignToCreator: board.autoAssignToCreator === true,
        teamPeopleCount: 1,
    })
        ? ACTOR
        : undefined;
}

function isActiveTask(task: GuestTask): boolean {
    return task.archivedAt == undefined;
}

function mapGuestTask(task: GuestTask, sandbox: GuestSandbox): Task {
    const parent = task.parentId
        ? sandbox.tasks.find((item) => item.id === task.parentId)
        : undefined;
    const gitLinks = (task.gitLinks ?? []).map((link, index) => ({
        branchName: link.branchName,
        id: link.id ?? guestGitLinkId(task.id, index),
        pr: link.pr ? { ...link.pr } : undefined,
        repositoryId: link.repositoryId,
    }));
    return {
        archivedAt: task.archivedAt,
        assignee: task.assignee,
        author: task.author,
        blockerIds: openBlockerIdsOf(task.id, sandbox),
        boardId: task.boardId,
        branchName: gitLinks[0]?.branchName,
        createdAt: task.createdAt,
        deadline: task.deadline,
        epicColor: task.epicColor,
        epicId: task.epicId,
        estimate: task.estimate,
        gitLinks: gitLinks.length > 0 ? gitLinks : undefined,
        hasOpenBlocker: hasOpenBlocker(
            task.id,
            parentGateTasks(sandbox),
            taskLinkEdges(sandbox)
        ),
        id: task.id,
        key: task.key,
        labelIds: task.labelIds,
        parentEpicId: parent?.epicId,
        parentId: task.parentId,
        parentKey: parent?.key,
        pr: gitLinks[0]?.pr,
        priority: task.priority,
        sprintId: task.sprintId,
        sprintPosition: task.sprintPosition,
        status: task.status,
        title: task.title,
        type: task.type,
    };
}

/** The drawer's half of a Guest Task (#426): Description and peers. */
function mapGuestTaskDetails(
    task: GuestTask,
    sandbox: GuestSandbox
): TaskDetails {
    return {
        description: task.description,
        id: task.id,
        relatedTasks: relatedPeersOf(task.id, sandbox),
    };
}

function maxPositionAmong(tasks: GuestTask[]): number {
    let max = -1;
    for (const task of tasks) {
        if (task.position > max) {
            max = task.position;
        }
    }
    return max;
}

function maxSprintPositionAmong(tasks: GuestTask[]): number {
    let max = -1;
    for (const task of tasks) {
        const position = task.sprintPosition ?? -1;
        if (position > max) {
            max = position;
        }
    }
    return max;
}

/**
 * Mirrors set_task_parent: same column id and name, else same name, else same
 * id, else the first column.
 */
function subtaskLinkStatus(
    status: string,
    sourceBoard: undefined | { columns: Array<{ id: string; name: string }> },
    targetBoard: {
        columns: Array<{ id: string; name: string; position: number }>;
    }
) {
    const sourceName = sourceBoard?.columns
        .find((column) => column.id === status)
        ?.name.trim()
        .toLowerCase();
    const ordered = targetBoard.columns.toSorted(
        (left, right) => left.position - right.position
    );
    const hasSourceName = (column: { name: string }) =>
        sourceName !== undefined &&
        column.name.trim().toLowerCase() === sourceName;
    const match =
        ordered.find(
            (column) => column.id === status && hasSourceName(column)
        ) ??
        ordered.find((column) => hasSourceName(column)) ??
        ordered.find((column) => column.id === status);
    return match?.id ?? firstColumnId(targetBoard);
}

const TASK_KEY_PREFIX: Record<TaskType, string> = {
    bug: "BUG",
    epic: "EPIC",
    story: "STORY",
    task: "TASK",
};

function nextTaskKey(tasks: GuestTask[], taskType: TaskType): string {
    const prefix = TASK_KEY_PREFIX[taskType];
    let max = 0;
    for (const task of tasks) {
        const match = new RegExp(String.raw`^${prefix}-(\d+)$`, "i").exec(
            task.key
        );
        if (match?.[1]) {
            max = Math.max(max, Number(match[1]));
        }
    }
    return `${prefix}-${max + 1}`;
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

/** Ids of the not archived Tasks with a `blocks` link to `taskId`. */
function openBlockerIdsOf(
    taskId: string,
    sandbox: Pick<GuestSandbox, "taskLinks" | "tasks">
): string[] | undefined {
    const ids = sandbox.taskLinks
        .filter(
            (link) => link.kind === "blocks" && link.targetTaskId === taskId
        )
        .map((link) => link.sourceTaskId)
        .filter((sourceId) => {
            const source = sandbox.tasks.find((item) => item.id === sourceId);
            return source !== undefined && isActiveTask(source);
        });
    return ids.length > 0 ? ids : undefined;
}

function parentGateTasks(sandbox: GuestSandbox): ParentGateTask[] {
    const doneByBoard = new Map<string, Set<string>>();
    for (const board of sandbox.boards) {
        doneByBoard.set(
            board.id,
            new Set(
                board.columns
                    .filter((column) => column.isDone)
                    .map((column) => column.id)
            )
        );
    }
    return sandbox.tasks.map((task) => ({
        archivedAt: task.archivedAt,
        id: task.id,
        isDone: doneByBoard.get(task.boardId)?.has(task.status) === true,
        parentId: task.parentId,
    }));
}

function relatedPeersOf(
    taskId: string,
    sandbox: Pick<GuestSandbox, "taskLinks" | "tasks">
): TaskLinkPeer[] {
    const peers: TaskLinkPeer[] = [];
    for (const link of sandbox.taskLinks) {
        const otherId =
            link.sourceTaskId === taskId
                ? link.targetTaskId
                : link.targetTaskId === taskId
                  ? link.sourceTaskId
                  : undefined;
        if (!otherId) continue;
        const other = sandbox.tasks.find((item) => item.id === otherId);
        if (!other) continue;
        peers.push({
            direction: link.sourceTaskId === taskId ? "outgoing" : "incoming",
            id: link.id,
            kind: link.kind,
            otherBoardId: other.boardId,
            otherId: other.id,
            otherKey: other.key,
            otherStatus: other.status,
            otherTitle: other.title,
        });
    }
    return peers;
}

function stakeIdsFromTask(task: GuestTask): StakePersonIds {
    return {
        assigneeId: task.assignee?.id ?? null,
        authorId: task.author?.id ?? null,
    };
}

function taskLinkEdges(
    sandbox: Pick<GuestSandbox, "taskLinks">
): TaskLinkEdge[] {
    return sandbox.taskLinks.map((link) => ({
        kind: link.kind,
        sourceId: link.sourceTaskId,
        targetId: link.targetTaskId,
    }));
}

function toEpicRuleTask(task: GuestTask): EpicRuleTask {
    return {
        archivedAt: task.archivedAt,
        epicColor: task.epicColor,
        epicId: task.epicId,
        estimate: task.estimate,
        id: task.id,
        parentId: task.parentId,
        projectId: task.projectId,
        sprintId: task.sprintId,
        type: task.type,
    };
}

/** Guest Mode Tasks adapter — mutates sessionStorage sandbox; never calls Supabase. */
export const guestTasksProvider: TasksProvider = {
    async archiveTaskRecord(taskId) {
        await guestTasksProvider.archiveTaskRecords([taskId]);
    },

    async archiveTaskRecords(taskIds) {
        const uniqueIds = [...new Set(taskIds.filter(Boolean))];
        let archivedCount = 0;
        updateGuestSandbox((sandbox) => {
            const gates = parentGateTasks(sandbox);
            const concurrentIds = new Set(uniqueIds);
            for (const taskId of uniqueIds) {
                const task = sandbox.tasks.find((item) => item.id === taskId);
                if (!task || task.archivedAt) continue;
                assertParentArchiveLegal(taskId, gates, { concurrentIds });
            }
            const now = new Date().toISOString();
            for (const taskId of uniqueIds) {
                const task = sandbox.tasks.find((item) => item.id === taskId);
                if (!task || task.archivedAt) continue;
                task.archivedAt = now;
                archivedCount += 1;
            }
        });
        return { archivedCount };
    },

    async clearTaskParent(taskId) {
        let updated: GuestTask | undefined;

        updateGuestSandbox((sandbox) => {
            const task = findTaskOrThrow(sandbox.tasks, taskId);
            const previousParentId = task.parentId;
            if (previousParentId == undefined) {
                updated = task;
                return;
            }

            const parent = sandbox.tasks.find(
                (item) => item.id === previousParentId
            );
            const parentKey = parent?.key;
            const childKey = task.key;
            delete task.parentId;

            if (parent && parentKey) {
                appendParentActivity(sandbox, {
                    field: "subtask",
                    from: { key: childKey },
                    projectId: parent.projectId,
                    taskId: parent.id,
                    to: null,
                });
            }
            appendParentActivity(sandbox, {
                field: "parent",
                from: parentKey ? { key: parentKey } : null,
                projectId: task.projectId,
                taskId: task.id,
                to: null,
            });
            updated = task;
        });

        if (!updated) {
            throw new Error("Task not found");
        }
        return mapGuestTask(updated, getGuestSandbox()!);
    },

    async createSubtaskRecord(parentId, title, taskType, sprintId) {
        const normalizedTitle = normalizeTaskTitle(title);
        let created: GuestTask | undefined;

        updateGuestSandbox((sandbox) => {
            const parent = findTaskOrThrow(sandbox.tasks, parentId);
            if (parent.archivedAt) {
                throw new Error(PARENT_LINK_ERROR.parent_missing);
            }

            assertParentLinkLegal(
                { projectId: parent.projectId },
                {
                    id: parent.id,
                    parentId: parent.parentId,
                    projectId: parent.projectId,
                },
                sandbox.tasks.map((task) => ({
                    id: task.id,
                    parentId: task.parentId,
                    projectId: task.projectId,
                }))
            );

            const board = sandbox.boards.find(
                (item) => item.id === parent.boardId
            );
            if (!board) {
                throw new Error("Board not found");
            }

            const status = firstColumnId(board);
            const resolvedType =
                taskType ?? board.defaultTaskType ?? ("task" as const);
            const columnTasks = sandbox.tasks.filter(
                (task) =>
                    task.boardId === parent.boardId &&
                    task.status === status &&
                    isActiveTask(task)
            );
            const maxPosition = maxPositionAmong(columnTasks);

            const parentSprint = parent.sprintId
                ? sandbox.sprints.find(
                      (sprint) => sprint.id === parent.sprintId
                  )
                : undefined;
            const resolvedSprintId =
                sprintId ??
                (parentSprint?.state === "draft" ||
                parentSprint?.state === "active"
                    ? parent.sprintId
                    : undefined);

            let sprintPosition: number | undefined;
            if (resolvedSprintId) {
                const sprintTasks = sandbox.tasks.filter(
                    (task) =>
                        task.sprintId === resolvedSprintId && isActiveTask(task)
                );
                sprintPosition = maxSprintPositionAmong(sprintTasks) + 1;
            }

            const assignee = guestCreateAssignee(board);
            created = {
                ...(assignee ? { assignee } : {}),
                author: ACTOR,
                boardId: parent.boardId,
                createdAt: new Date().toISOString(),
                id: crypto.randomUUID(),
                key: nextTaskKey(sandbox.tasks, resolvedType),
                parentId: parent.id,
                position: maxPosition + 1,
                priority: DEFAULT_TASK_PRIORITY,
                projectId: parent.projectId,
                ...(resolvedSprintId
                    ? { sprintId: resolvedSprintId, sprintPosition }
                    : {}),
                status,
                title: normalizedTitle,
                type: resolvedType,
            };
            enforceEpicRules(sandbox, created);
            sandbox.tasks.push(created);

            enrollWatchersOnCreate(sandbox, created);

            appendParentActivity(sandbox, {
                field: "subtask",
                from: null,
                projectId: parent.projectId,
                taskId: parent.id,
                to: { key: created.key },
            });
            appendParentActivity(sandbox, {
                field: "parent",
                from: null,
                projectId: parent.projectId,
                taskId: created.id,
                to: { key: parent.key },
            });
        });

        if (!created) {
            throw new Error("Failed to create task");
        }
        return mapGuestTask(created, getGuestSandbox()!);
    },

    async createTaskLinkRecord(sourceTaskId, targetTaskId, kind) {
        let updated: GuestTask | undefined;

        updateGuestSandbox((sandbox) => {
            const source = findTaskOrThrow(sandbox.tasks, sourceTaskId);
            const target = findTaskOrThrow(sandbox.tasks, targetTaskId);
            assertTaskLinkLegal(
                sourceTaskId,
                targetTaskId,
                kind,
                sandbox.tasks.map((task) => ({
                    id: task.id,
                    parentId: task.parentId,
                    projectId: task.projectId,
                })),
                sandbox.taskLinks.map((link) => ({
                    kind: link.kind,
                    sourceId: link.sourceTaskId,
                    targetId: link.targetTaskId,
                }))
            );

            sandbox.taskLinks.push({
                id: crypto.randomUUID(),
                kind,
                sourceTaskId,
                targetTaskId,
            });

            appendTaskLinkActivity(sandbox, {
                from: null,
                projectId: source.projectId,
                taskId: source.id,
                to: { key: target.key, kind },
            });
            appendTaskLinkActivity(sandbox, {
                from: null,
                projectId: target.projectId,
                taskId: target.id,
                to: { key: source.key, kind },
            });
            updated = source;
        });

        if (!updated) {
            throw new Error("Task not found");
        }
        return mapGuestTask(updated, getGuestSandbox()!);
    },

    async createTaskRecord(
        projectId,
        boardId,
        status,
        title,
        taskType,
        sprintId,
        extras
    ) {
        const normalizedTitle = normalizeTaskTitle(title);
        let created: GuestTask | undefined;

        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            const resolvedType =
                taskType ?? board.defaultTaskType ?? ("task" as const);

            const columnTasks = sandbox.tasks.filter(
                (task) =>
                    task.boardId === boardId &&
                    task.status === status &&
                    isActiveTask(task)
            );
            const maxPosition = maxPositionAmong(columnTasks);

            let sprintPosition: number | undefined;
            if (sprintId) {
                const sprintTasks = sandbox.tasks.filter(
                    (task) => task.sprintId === sprintId && isActiveTask(task)
                );
                sprintPosition = maxSprintPositionAmong(sprintTasks) + 1;
            }

            const assignee =
                extras?.assigneeId === undefined
                    ? guestCreateAssignee(board)
                    : extras.assigneeId === null
                      ? undefined
                      : extras.assigneeId === ACTOR.id
                        ? ACTOR
                        : { id: extras.assigneeId, name: extras.assigneeId };
            const priority =
                extras?.priority === undefined
                    ? DEFAULT_TASK_PRIORITY
                    : (extras.priority ?? undefined);
            created = {
                ...(assignee ? { assignee } : {}),
                author: ACTOR,
                boardId,
                createdAt: new Date().toISOString(),
                id: crypto.randomUUID(),
                key: nextTaskKey(sandbox.tasks, resolvedType),
                position: maxPosition + 1,
                ...(priority ? { priority } : {}),
                projectId,
                ...(sprintId ? { sprintId, sprintPosition } : {}),
                status,
                title: normalizedTitle,
                type: resolvedType,
                ...(resolvedType === "epic"
                    ? extras?.epicColor
                        ? { epicColor: extras.epicColor }
                        : {}
                    : extras?.epicId
                      ? { epicId: extras.epicId }
                      : {}),
            };
            enforceEpicRules(sandbox, created);
            sandbox.tasks.push(created);
            enrollWatchersOnCreate(sandbox, created);
        });

        if (!created) {
            throw new Error("Failed to create task");
        }
        return mapGuestTask(created, getGuestSandbox()!);
    },

    async deleteTaskLinkRecord(linkId) {
        updateGuestSandbox((sandbox) => {
            const link = sandbox.taskLinks.find((item) => item.id === linkId);
            if (!link) {
                throw new Error("Task Link not found");
            }
            const source = sandbox.tasks.find(
                (task) => task.id === link.sourceTaskId
            );
            const target = sandbox.tasks.find(
                (task) => task.id === link.targetTaskId
            );
            sandbox.taskLinks = sandbox.taskLinks.filter(
                (item) => item.id !== linkId
            );
            if (source && target) {
                appendTaskLinkActivity(sandbox, {
                    from: { key: target.key, kind: link.kind },
                    projectId: source.projectId,
                    taskId: source.id,
                    to: null,
                });
                appendTaskLinkActivity(sandbox, {
                    from: { key: source.key, kind: link.kind },
                    projectId: target.projectId,
                    taskId: target.id,
                    to: null,
                });
            }
        });
    },

    async deleteTaskRecord(taskId) {
        updateGuestSandbox((sandbox) => {
            findTaskOrThrow(sandbox.tasks, taskId);
            assertParentDeleteLegal(taskId, parentGateTasks(sandbox));
            sandbox.tasks = sandbox.tasks.filter((task) => task.id !== taskId);
            // Mirrors tasks_epic_id_fkey `on delete set null`.
            for (const task of sandbox.tasks) {
                if (task.epicId === taskId) delete task.epicId;
            }
            sandbox.comments = sandbox.comments.filter(
                (comment) => comment.taskId !== taskId
            );
            sandbox.activity = sandbox.activity.filter(
                (event) => event.taskId !== taskId
            );
            sandbox.taskLinks = sandbox.taskLinks.filter(
                (link) =>
                    link.sourceTaskId !== taskId && link.targetTaskId !== taskId
            );
            if (sandbox.taskWatchers) {
                sandbox.taskWatchers = sandbox.taskWatchers.filter(
                    (row) => row.taskId !== taskId
                );
            }
            sandbox.notifications = sandbox.notifications.filter(
                (row) => row.taskId !== taskId
            );
            for (const sprint of sandbox.sprints) {
                sprint.committedTaskIds = sprint.committedTaskIds.filter(
                    (id) => id !== taskId
                );
                sprint.completedTaskIds = sprint.completedTaskIds.filter(
                    (id) => id !== taskId
                );
            }
        });
    },

    async fetchArchivedTasks(boardId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        return sandbox.tasks
            .filter((task) => task.boardId === boardId && !isActiveTask(task))
            .toSorted((a, b) => {
                const aTime = Date.parse(a.archivedAt!);
                const bTime = Date.parse(b.archivedAt!);
                return bTime - aTime;
            })
            .map((task) => mapGuestTask(task, sandbox));
    },

    async fetchBoardTasks(boardId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const boardTasks = sandbox.tasks.filter(
            (task) => task.boardId === boardId && isActiveTask(task)
        );
        const tasks = boardTasks.map((task) => mapGuestTask(task, sandbox));
        const taskPositions = new Map(
            boardTasks.map((task) => [task.id, task.position] as const)
        );
        return {
            taskPositions,
            tasks: sortTasksByPosition(tasks, taskPositions),
        };
    },

    async fetchProjectEpics(projectId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const doneColumns = new Map(
            sandbox.boards.map((board) => [
                board.id,
                new Set(
                    board.columns
                        .filter((column) => column.isDone)
                        .map((column) => column.id)
                ),
            ])
        );
        return summarizeProjectEpics(
            sandbox.tasks.map((task) => ({
                ...toEpicRuleTask(task),
                boardId: task.boardId,
                createdAt: task.createdAt,
                key: task.key,
                status: task.status,
                title: task.title,
            })),
            projectId,
            (boardId, status) => doneColumns.get(boardId)?.has(status) === true
        );
    },

    async fetchProjectTasks(projectId, options) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const includeArchived = options?.includeArchived === true;
        return sandbox.tasks
            .filter(
                (task) =>
                    task.projectId === projectId &&
                    (includeArchived || isActiveTask(task))
            )
            .map((task) => mapGuestTask(task, sandbox));
    },

    async fetchTaskByKey(projectId, taskKey) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const key = taskKey.trim().toUpperCase();
        const task = sandbox.tasks.find(
            (item) => item.projectId === projectId && item.key === key
        );
        if (!task) return null;
        return {
            archivedAt: task.archivedAt,
            boardId: task.boardId,
            id: task.id,
            key: task.key,
        };
    },

    async fetchTaskDetails(taskId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const task = sandbox.tasks.find((item) => item.id === taskId);
        return task ? mapGuestTaskDetails(task, sandbox) : null;
    },

    async fetchTaskLabelIds(taskId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const task = sandbox.tasks.find((item) => item.id === taskId);
        return [...(task?.labelIds ?? [])];
    },

    async fetchTeamTasks(teamId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        const projects = new Map(
            sandbox.projects
                .filter((project) => project.teamId === teamId)
                .map((project) => [project.id, project] as const)
        );
        const boards = new Map(
            sandbox.boards.map((board) => [board.id, board] as const)
        );
        return sandbox.tasks
            .filter(
                (task) =>
                    projects.has(task.projectId) &&
                    task.type !== "epic" &&
                    isActiveTask(task)
            )
            .map((task) => {
                const board = boards.get(task.boardId);
                const column = board?.columns.find(
                    (item) => item.id === task.status
                );
                return {
                    assignee: task.assignee,
                    boardId: task.boardId,
                    boardName: board?.name ?? "",
                    createdAt: task.createdAt,
                    deadline: task.deadline,
                    id: task.id,
                    isDone: column?.isDone === true,
                    key: task.key,
                    priority: task.priority,
                    projectId: task.projectId,
                    projectName: projects.get(task.projectId)?.name ?? "",
                    status: task.status,
                    statusName: column?.name ?? task.status,
                    title: task.title,
                    type: task.type,
                };
            });
    },

    async moveTaskTreeToBoard({
        subtasks,
        targetBoardId,
        targetSprintId,
        targetStatus,
        taskId,
    }) {
        // One sandbox write: a refused step leaves every Task where it was.
        updateGuestSandbox((sandbox) => {
            const parent = sandbox.tasks.find(
                (item) => item.id === taskId && isActiveTask(item)
            );
            if (!parent) {
                throw new Error("Task not found");
            }
            const board = sandbox.boards.find(
                (item) => item.id === targetBoardId
            );
            if (board?.projectId !== parent.projectId) {
                throw new Error("Target Board not found");
            }
            if (targetSprintId) {
                const sprint = sandbox.sprints.find(
                    (item) => item.id === targetSprintId
                );
                if (
                    sprint?.boardId !== targetBoardId ||
                    (sprint.state !== "draft" && sprint.state !== "active")
                ) {
                    throw new Error(
                        "Target Sprint must be a Draft or Active Sprint on the destination Board"
                    );
                }
            }

            const moves = [
                { status: targetStatus, taskId },
                ...subtasks.map((subtask) => {
                    const stored = findTaskOrThrow(
                        sandbox.tasks,
                        subtask.taskId
                    );
                    if (stored.parentId !== taskId || !isActiveTask(stored)) {
                        throw new Error("Task is not a Subtask of this Task");
                    }
                    return subtask;
                }),
            ];
            if (new Set(moves.map((move) => move.taskId)).size < moves.length) {
                throw new Error("A Task is listed more than once");
            }
            const listedIds = new Set(moves.map((move) => move.taskId));
            if (
                sandbox.tasks.some(
                    (item) =>
                        item.parentId === taskId &&
                        item.boardId === parent.boardId &&
                        isActiveTask(item) &&
                        !listedIds.has(item.id)
                )
            ) {
                throw new Error(
                    "Every Subtask on the source Board must move with the Task"
                );
            }

            for (const move of moves) {
                if (
                    !board.columns.some((column) => column.id === move.status)
                ) {
                    throw new Error(
                        "Target column is not on the destination Board"
                    );
                }
                const task = findTaskOrThrow(sandbox.tasks, move.taskId);
                assertDoneMoveLegal(
                    sandbox,
                    move.taskId,
                    move.status,
                    targetBoardId
                );
                const columnTasks = sandbox.tasks.filter(
                    (item) =>
                        item.boardId === targetBoardId &&
                        item.status === move.status &&
                        item.id !== move.taskId &&
                        isActiveTask(item)
                );

                task.boardId = targetBoardId;
                task.status = move.status;
                task.position = maxPositionAmong(columnTasks) + 1;
                delete task.sprintId;
                delete task.sprintPosition;
            }

            if (!targetSprintId) return;
            let sprintPosition = maxSprintPositionAmong(
                sandbox.tasks.filter(
                    (item) =>
                        item.sprintId === targetSprintId && isActiveTask(item)
                )
            );
            for (const move of moves) {
                const task = findTaskOrThrow(sandbox.tasks, move.taskId);
                sprintPosition += 1;
                task.sprintId = targetSprintId;
                task.sprintPosition = sprintPosition;
            }
        });
    },

    async persistTaskMoves(boardId, updates) {
        if (updates.length === 0) return;

        updateGuestSandbox((sandbox) => {
            for (const update of updates) {
                const task = findTaskOrThrow(sandbox.tasks, update.id);
                if (task.boardId !== boardId) {
                    throw new Error("Task is not on this board");
                }
                if (update.keepStatus) {
                    // Only renumbered (#424): as `persist_task_moves`.
                    if (task.status === update.status) {
                        task.position = update.position;
                    }
                    continue;
                }
                if (task.status !== update.status) {
                    assertDoneMoveLegal(
                        sandbox,
                        update.id,
                        update.status,
                        boardId
                    );
                }
                task.status = update.status;
                task.position = update.position;
            }
        });
    },

    async restoreTaskRecord(taskId, boardId) {
        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            const task = findTaskOrThrow(sandbox.tasks, taskId);
            if (!task.archivedAt) {
                return;
            }

            const columnIds = board.columns.map((column) => column.id);
            const status = resolveRestoreTaskStatus(task.status, columnIds);
            const columnTasks = sandbox.tasks.filter(
                (item) =>
                    item.boardId === boardId &&
                    item.status === status &&
                    item.id !== taskId &&
                    isActiveTask(item)
            );

            task.status = status;
            task.position = maxPositionAmong(columnTasks) + 1;
            delete task.archivedAt;

            const parent = task.parentId
                ? sandbox.tasks.find((item) => item.id === task.parentId)
                : undefined;
            const parentSprint = parent?.sprintId
                ? sandbox.sprints.find(
                      (sprint) => sprint.id === parent.sprintId
                  )
                : undefined;
            const restoredSprintId = resolveRestoreSubtaskSprintId({
                parentId: task.parentId,
                parentSprintId: parent?.sprintId,
                parentSprintIsLive:
                    parentSprint?.state === "draft" ||
                    parentSprint?.state === "active",
            });
            if (restoredSprintId) {
                const sprintTasks = sandbox.tasks.filter(
                    (item) =>
                        item.sprintId === restoredSprintId &&
                        item.id !== taskId &&
                        isActiveTask(item)
                );
                task.sprintId = restoredSprintId;
                task.sprintPosition = maxSprintPositionAmong(sprintTasks) + 1;
            }
        });
    },

    async setTaskParent(childId, parentId) {
        let updated: GuestTask | undefined;

        updateGuestSandbox((sandbox) => {
            const child = findTaskOrThrow(sandbox.tasks, childId);
            if (child.archivedAt) {
                throw new Error("Task not found");
            }
            if (child.parentId != undefined) {
                throw new Error("Task already has a Parent Task");
            }

            const parent = findTaskOrThrow(sandbox.tasks, parentId);
            if (parent.archivedAt) {
                throw new Error(PARENT_LINK_ERROR.parent_missing);
            }

            assertParentLinkLegal(
                {
                    id: child.id,
                    parentId: child.parentId,
                    projectId: child.projectId,
                },
                {
                    id: parent.id,
                    parentId: parent.parentId,
                    projectId: parent.projectId,
                },
                sandbox.tasks.map((task) => ({
                    id: task.id,
                    parentId: task.parentId,
                    projectId: task.projectId,
                }))
            );

            const board = sandbox.boards.find(
                (item) => item.id === parent.boardId
            );
            if (!board) {
                throw new Error("Board not found");
            }

            enforceEpicRules(
                sandbox,
                { ...child, parentId: parent.id },
                toEpicRuleTask(child)
            );

            const sameBoard = child.boardId === parent.boardId;
            const status = subtaskLinkStatus(
                child.status,
                sandbox.boards.find((item) => item.id === child.boardId),
                board
            );
            const keepsPlace = sameBoard && child.status === status;
            const columnTasks = sandbox.tasks.filter(
                (task) =>
                    task.boardId === parent.boardId &&
                    task.status === status &&
                    isActiveTask(task)
            );
            const position = keepsPlace
                ? child.position
                : maxPositionAmong(columnTasks) + 1;

            const parentSprint = parent.sprintId
                ? sandbox.sprints.find(
                      (sprint) => sprint.id === parent.sprintId
                  )
                : undefined;
            const parentOpenSprintId =
                parentSprint?.state === "draft" ||
                parentSprint?.state === "active"
                    ? parent.sprintId
                    : undefined;
            // No open Sprint to follow: a Task on the Parent's Board stays put.
            const resolvedSprintId =
                parentOpenSprintId ?? (sameBoard ? child.sprintId : undefined);

            let sprintPosition: number | undefined;
            if (resolvedSprintId && resolvedSprintId === child.sprintId) {
                sprintPosition = child.sprintPosition;
            } else if (resolvedSprintId) {
                const sprintTasks = sandbox.tasks.filter(
                    (task) =>
                        task.sprintId === resolvedSprintId && isActiveTask(task)
                );
                sprintPosition = maxSprintPositionAmong(sprintTasks) + 1;
            }

            child.boardId = parent.boardId;
            child.parentId = parent.id;
            // Becoming a Subtask: Epic membership now comes from the Parent.
            delete child.epicId;
            child.position = position;
            child.status = status;
            if (resolvedSprintId) {
                child.sprintId = resolvedSprintId;
                child.sprintPosition = sprintPosition;
            } else {
                delete child.sprintId;
                delete child.sprintPosition;
            }

            appendParentActivity(sandbox, {
                field: "subtask",
                from: null,
                projectId: parent.projectId,
                taskId: parent.id,
                to: { key: child.key },
            });
            appendParentActivity(sandbox, {
                field: "parent",
                from: null,
                projectId: child.projectId,
                taskId: child.id,
                to: { key: parent.key },
            });

            updated = child;
        });

        if (!updated) {
            throw new Error("Task not found");
        }
        return mapGuestTask(updated, getGuestSandbox()!);
    },

    async updateTaskDetails(taskId, patch, labelIds) {
        updateGuestSandbox((sandbox) => {
            const task = findTaskOrThrow(sandbox.tasks, taskId);
            const before = toEpicRuleTask(task);
            applyPatchWithWatchEnrollment(sandbox, task, patch);
            enforceEpicRules(sandbox, task, before);
            if (labelIds !== undefined) {
                task.labelIds =
                    labelIds === null || labelIds.length === 0
                        ? undefined
                        : [...labelIds];
            }
        });
    },

    async updateTaskRecord(taskId, patch) {
        updateGuestSandbox((sandbox) => {
            const task = findTaskOrThrow(sandbox.tasks, taskId);
            if (patch.status !== undefined && patch.status !== task.status) {
                assertDoneMoveLegal(
                    sandbox,
                    taskId,
                    patch.status,
                    task.boardId
                );
            }
            const before = toEpicRuleTask(task);
            applyPatchWithWatchEnrollment(sandbox, task, patch);
            enforceEpicRules(sandbox, task, before);
        });
    },
};
