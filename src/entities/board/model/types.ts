import type { WorkItemTaskType } from "@/entities/task";

export type BoardColumn = {
    id: string;
    /** Close Sprint pre-checks Tasks in this column as completed. ≤1 per board. */
    isDone: boolean;
    name: string;
};

/** The DB check `boards_default_task_type_not_epic` refuses an Epic. */
export type BoardDefaultTaskType = WorkItemTaskType;

/**
 * Development Board: where `github-webhook` moves a Task after its PR merges
 * into the Base branch. `column` uses `mergeTargetColumnId`.
 */
export type BoardMergeTargetMode = "column" | "last_column" | "none";

export type BoardRepositoryBaseBranch = {
    baseBranch: string;
    repositoryId: string;
};

/** A column read Project-wide (`fetchProjectColumns`): it names its Board. */
export type ProjectBoardColumn = BoardColumn & { boardId: string };

export type ProjectBoardRecord = {
    allowedHeadPatterns: string[];
    /** Assign new Tasks on this Board to the creator when the Team is solo. */
    autoAssignToCreator: boolean;
    /**
     * Single-repo view of `repositoryBaseBranches[0]` (null when none). Kept
     * so screens built for one Repository read unchanged.
     */
    baseBranch: null | string;
    /** Prefill for new Tasks created on this board when type is omitted. */
    defaultTaskType: BoardDefaultTaskType;
    id: string;
    /** Git branch mapping (Base branch + Allowed head patterns). */
    isDevelopment: boolean;
    /** Set when `mergeTargetMode === "column"`. */
    mergeTargetColumnId: null | string;
    mergeTargetMode: BoardMergeTargetMode;
    name: string;
    position: number;
    projectId: string;
    /** Base branch per Repository (`board_repositories`); empty unless isDevelopment. */
    repositoryBaseBranches: BoardRepositoryBaseBranch[];
};
