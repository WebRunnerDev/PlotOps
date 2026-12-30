import type {
    BoardDefaultTaskType,
    BoardMergeTargetMode,
    BoardRepositoryBaseBranch,
} from "@/entities/board";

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
