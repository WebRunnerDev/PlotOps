import type {
    EpicColor,
    Task,
    TaskEstimate,
    TaskPriority,
    TaskPullRequest,
} from "@/entities/task";
import type { TaskRecordPatch } from "@/features/tasks/api/tasks-api";

import {
    applyGitLinkDetails,
    type GitLinkTarget,
} from "@/features/tasks/lib/task-git-links";

/** An edit of a Task's details: an absent field stays as it is. */
export type TaskDetailsUpdate = Partial<
    Omit<
        Task,
        | "assignee"
        | "author"
        | "branchName"
        | "deadline"
        | "description"
        | "epicColor"
        | "epicId"
        | "estimate"
        | "id"
        | "labelIds"
        | "linkedCommitSha"
        | "parentEpicId"
        | "pr"
        | "priority"
        | "status"
    >
> & {
    /** Pass `null` to clear assignee or author. */
    assignee?: null | Task["assignee"];
    author?: null | Task["author"];
    /** Pass `null` to clear a linked branch. */
    branchName?: null | string;
    /** Pass `null` to clear the deadline. */
    deadline?: null | string;
    /** Pass `null` to clear the description. */
    description?: null | string;
    /** Epics only; `null` resets to the default colour. */
    epicColor?: EpicColor | null;
    /** Root non-Epic Tasks only; `null` removes the Task from its Epic. */
    epicId?: null | string;
    /** Pass `null` to clear estimate (unestimated). Manager+ only. */
    estimate?: null | TaskEstimate;
    /**
     * Git link whose `branchName` / `pr` change (ADR 0036). A new link id
     * adds a Git link. Optional while the Project holds exactly one
     * Repository and the Task at most one Git link in it.
     */
    gitLink?: GitLinkTarget;
    /** Pass `null` (or `[]`) to clear all labels. */
    labelIds?: null | string[];
    /** Pass `null` to clear a manually linked commit SHA. */
    linkedCommitSha?: null | string;
    /** Pass `null` to clear a linked pull request. */
    pr?: null | TaskPullRequest;
    /** Pass `null` to clear priority (“None”). */
    priority?: null | TaskPriority;
};

/**
 * The Task as a Board's list shows it after an edit, before the server
 * answers. Lists carry no Description (#426), so an edit of it is not here.
 */
export function applyTaskDetailsUpdate(
    task: Task,
    details: Omit<TaskDetailsUpdate, "description">
): Task {
    const {
        assignee: nextAssignee,
        author: nextAuthor,
        branchName: nextBranch,
        deadline: nextDeadline,
        epicColor: nextEpicColor,
        epicId: nextEpicId,
        estimate: nextEstimate,
        gitLink: nextGitLink,
        labelIds: nextLabelIds,
        linkedCommitSha: nextLinkedCommit,
        pr: nextPr,
        priority: nextPriority,
        ...rest
    } = details;
    // Mirror the server's silent clears (assert_task_epic_rules).
    const nextType = rest.type ?? task.type;
    const epicFields =
        nextType === "epic"
            ? {
                  epicColor:
                      nextEpicColor === undefined
                          ? task.epicColor
                          : (nextEpicColor ?? undefined),
                  epicId: undefined,
                  estimate: undefined,
              }
            : {
                  epicColor: undefined,
                  epicId:
                      nextEpicId === undefined
                          ? task.epicId
                          : (nextEpicId ?? undefined),
              };
    return {
        ...task,
        ...rest,
        ...epicFields,
        ...(nextAssignee === undefined
            ? {}
            : { assignee: nextAssignee ?? undefined }),
        ...(nextAuthor === undefined
            ? {}
            : { author: nextAuthor ?? undefined }),
        ...applyGitLinkDetails(task, nextGitLink, {
            branchName: nextBranch,
            pr: nextPr,
        }),
        ...(nextLinkedCommit === undefined
            ? {}
            : {
                  linkedCommitSha: nextLinkedCommit ?? undefined,
              }),
        ...(nextDeadline === undefined
            ? {}
            : { deadline: nextDeadline ?? undefined }),
        ...(nextEstimate === undefined
            ? {}
            : { estimate: nextEstimate ?? undefined }),
        ...(nextLabelIds === undefined
            ? {}
            : {
                  labelIds:
                      nextLabelIds && nextLabelIds.length > 0
                          ? nextLabelIds
                          : undefined,
              }),
        ...(nextPriority === undefined
            ? {}
            : { priority: nextPriority ?? undefined }),
        ...(nextType === "epic" ? { estimate: undefined } : {}),
    };
}

/** The edit as the `tasks` row patch the provider saves; Labels go beside it. */
export function taskDetailsRecordPatch(
    details: TaskDetailsUpdate
): TaskRecordPatch {
    const patch: TaskRecordPatch = {};
    if (details.title !== undefined) patch.title = details.title;
    if (details.description !== undefined) {
        patch.description = details.description ?? null;
    }
    if (details.priority !== undefined) {
        patch.priority = details.priority ?? null;
    }
    if (details.estimate !== undefined) {
        patch.estimate = details.estimate ?? null;
    }
    if (details.deadline !== undefined) {
        patch.deadline = details.deadline ?? null;
    }
    if (details.branchName !== undefined) {
        patch.branch_name = details.branchName ?? null;
    }
    if (details.linkedCommitSha !== undefined) {
        patch.linked_commit_sha = details.linkedCommitSha ?? null;
    }
    if (details.pr !== undefined) {
        if (details.pr === null) {
            patch.pr_number = null;
            patch.pr_state = null;
            patch.pr_url = null;
        } else {
            patch.pr_number = details.pr.number;
            patch.pr_state = details.pr.state;
            patch.pr_url = details.pr.url;
        }
    }
    if (
        details.gitLink !== undefined &&
        (details.branchName !== undefined || details.pr !== undefined)
    ) {
        patch.git_link_id = details.gitLink.linkId;
        patch.repository_id = details.gitLink.repositoryId;
    }
    if (details.type !== undefined) {
        patch.task_type = details.type;
    }
    if (details.epicId !== undefined) {
        patch.epic_id = details.epicId ?? null;
    }
    if (details.epicColor !== undefined) {
        patch.epic_color = details.epicColor ?? null;
    }
    if (details.assignee !== undefined) {
        patch.assignee_id = details.assignee?.id ?? null;
    }
    if (details.author !== undefined) {
        patch.author_id = details.author?.id ?? null;
    }
    return patch;
}
