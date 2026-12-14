export type BoardColumn = {
    id: string;
    /** Close Sprint pre-checks Tasks in this column as completed. ≤1 per board. */
    isDone: boolean;
    name: string;
};

/**
 * Level-0 slice of tasks.TaskType (Epic excluded by `boards_default_task_type_not_epic`).
 * Kept local so `boards` stays a leaf module.
 */
export type BoardDefaultTaskType = "bug" | "story" | "task";

/**
 * Development Board: where `github-webhook` moves a Task after its PR merges
 * into the Base branch. `column` uses `mergeTargetColumnId`.
 */
export type BoardMergeTargetMode = "column" | "last_column" | "none";

export type BoardRepositoryBaseBranch = {
    baseBranch: string;
    repositoryId: string;
};

/**
 * A Project Repository as Board settings need it. Local so `boards` stays a
 * leaf module (mirrors `projects` ProjectRepository).
 */
export type BoardSettingsRepository = {
    defaultBranch: string;
    fullName: string;
    id: string;
};

export type CreateBoardInput = {
    /** One Base branch for every Repository (Board switcher, single-repo UI). */
    baseBranch?: string;
    isDevelopment: boolean;
    /**
     * Base branch per Repository, applied after the Board is seeded. A
     * Repository left out keeps its default branch.
     */
    repositoryBaseBranches?: BoardRepositoryBaseBranch[];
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

export type UpdateBoardPatch = {
    allowed_head_patterns?: string[];
    auto_assign_to_creator?: boolean;
    default_task_type?: BoardDefaultTaskType;
    is_development?: boolean;
    merge_target_column_id?: null | string;
    merge_target_mode?: BoardMergeTargetMode;
    name?: string;
    position?: number;
    /**
     * Base branch per Repository (`board_repositories`). Only rows of a
     * Development Board are written; turning Development off clears them.
     */
    repository_base_branches?: BoardRepositoryBaseBranch[];
};
