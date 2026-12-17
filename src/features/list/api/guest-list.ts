import type { EpicColor } from "@/entities/task";
import type { ListProvider } from "@/features/list/api/list-provider";

import { getGuestSandbox, type GuestSandbox } from "@/features/guest-mode";
import { toListRpcArguments } from "@/features/list/lib/list-query";
import {
    commentPlainText,
    type ListSearchableComment,
    type ListSearchableTask,
    runListQuery,
} from "@/features/list/lib/run-list-query";

/** Guest Mode: the List over the sandbox, by the same rules as the RPC. */
export const guestListProvider: ListProvider = {
    async fetchListPage({
        commentTaskIds,
        limit,
        offset,
        projectId,
        query,
        today,
    }) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        return runListQuery(
            toGuestListTasks(sandbox, projectId),
            toListRpcArguments(query, today),
            { commentTaskIds, limit, offset }
        );
    },
};

function stripTags(html: string): string {
    return html.replaceAll(/<[^>]*>/g, " ");
}

/** Every Task of a Guest Project as a List row, archived and Epics included. */
function toGuestListTasks(
    sandbox: GuestSandbox,
    projectId: string
): ListSearchableTask[] {
    const boards = new Map(sandbox.boards.map((board) => [board.id, board]));
    const tasksById = new Map(sandbox.tasks.map((task) => [task.id, task]));
    const sprints = new Map(
        sandbox.sprints.map((sprint) => [sprint.id, sprint])
    );
    const labels = new Map(sandbox.labels.map((label) => [label.id, label]));

    // As `has_open_blocker`: the blocker exists, is not archived, not in Done.
    const isOpenBlocker = (taskId: string): boolean => {
        const blocker = tasksById.get(taskId);
        if (!blocker || blocker.archivedAt !== undefined) return false;
        const column = boards
            .get(blocker.boardId)
            ?.columns.find((item) => item.id === blocker.status);
        return column?.isDone !== true;
    };

    const lastActivity = new Map<string, string>();
    for (const event of sandbox.activity) {
        const previous = lastActivity.get(event.taskId);
        if (!previous || Date.parse(event.createdAt) > Date.parse(previous)) {
            lastActivity.set(event.taskId, event.createdAt);
        }
    }

    const fieldsByType = new Map<string, Set<string>>();
    for (const field of sandbox.customFieldDefinitions) {
        if (field.projectId !== projectId) continue;
        for (const type of field.appliesTo) {
            const ids = fieldsByType.get(type) ?? new Set<string>();
            ids.add(field.id);
            fieldsByType.set(type, ids);
        }
    }

    // Newest first, as the RPC picks the snippet's Comment.
    const commentsByTask = new Map<string, ListSearchableComment[]>();
    const comments = sandbox.comments
        .filter((comment) => comment.projectId === projectId)
        .toSorted(
            (left, right) =>
                Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
                left.id.localeCompare(right.id)
        );
    for (const comment of comments) {
        const list = commentsByTask.get(comment.taskId) ?? [];
        list.push({
            authorName: comment.author?.name,
            createdAt: comment.createdAt,
            id: comment.id,
            text: commentPlainText(comment.body),
        });
        commentsByTask.set(comment.taskId, list);
    }

    const customValues = new Map<string, Map<string, string>>();
    for (const value of sandbox.customFieldValues) {
        const values = customValues.get(value.taskId) ?? new Map();
        values.set(value.fieldId, value.value);
        customValues.set(value.taskId, values);
    }

    return sandbox.tasks
        .filter((task) => task.projectId === projectId)
        .map((task) => {
            const board = boards.get(task.boardId);
            const column = board?.columns.find(
                (item) => item.id === task.status
            );
            const parent = task.parentId
                ? tasksById.get(task.parentId)
                : undefined;
            const epicId = task.epicId ?? parent?.epicId;
            const epic = epicId ? tasksById.get(epicId) : undefined;
            const sprint = task.sprintId
                ? sprints.get(task.sprintId)
                : undefined;
            const pullRequests = (task.gitLinks ?? []).flatMap((link) =>
                link.pr ? [link.pr] : []
            );
            const activityAt = lastActivity.get(task.id);
            const updatedAt =
                activityAt &&
                Date.parse(activityAt) > Date.parse(task.createdAt)
                    ? activityAt
                    : task.createdAt;
            const labelIds = task.labelIds ?? [];

            return {
                applicableFieldIds: fieldsByType.get(task.type) ?? new Set(),
                comments: commentsByTask.get(task.id) ?? [],
                customValues: customValues.get(task.id) ?? new Map(),
                description: stripTags(task.description ?? ""),
                labelNames: labelIds.flatMap((id) => {
                    const label = labels.get(id);
                    return label ? [label.name] : [];
                }),
                row: {
                    archivedAt: task.archivedAt,
                    assignee: task.assignee,
                    author: task.author,
                    boardId: task.boardId,
                    boardName: board?.name ?? "",
                    columnName: column?.name,
                    createdAt: task.createdAt,
                    deadline: task.deadline,
                    epic: epic
                        ? {
                              color: epic.epicColor as EpicColor | undefined,
                              id: epic.id,
                              key: epic.key,
                              title: epic.title,
                          }
                        : undefined,
                    estimate: task.estimate,
                    hasOpenBlocker: sandbox.taskLinks.some(
                        (link) =>
                            link.kind === "blocks" &&
                            link.targetTaskId === task.id &&
                            isOpenBlocker(link.sourceTaskId)
                    ),
                    hasPr: pullRequests.length > 0,
                    id: task.id,
                    isDone: column?.isDone === true,
                    key: task.key,
                    labelIds,
                    parentId: task.parentId,
                    parentKey: parent?.key,
                    priority: task.priority,
                    prMerged: pullRequests.some((pr) => pr.state === "merged"),
                    sprintId: task.sprintId,
                    sprintName: sprint?.name,
                    status: task.status,
                    title: task.title,
                    type: task.type,
                    updatedAt,
                },
            };
        });
}
