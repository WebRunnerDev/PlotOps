import type { BoardsProvider } from "@/features/boards/api/boards-provider";
import type {
    BoardColumn,
    BoardRepositoryBaseBranch,
    ProjectBoardColumn,
    ProjectBoardRecord,
} from "@/features/boards/model/types";
import type { GuestBoard, GuestSandbox } from "@/features/guest-mode";

import { normalizeBoardDevelopmentPatch } from "@/features/boards/lib/normalize-board-development-patch";
import { DEFAULT_KANBAN_COLUMNS } from "@/features/boards/model/constants";
import { getGuestSandbox, updateGuestSandbox } from "@/features/guest-mode";

function mapBoard(board: GuestBoard): ProjectBoardRecord {
    const repositoryBaseBranches = board.repositoryBaseBranches.map(
        (entry) => ({ ...entry })
    );
    return {
        allowedHeadPatterns: [...board.allowedHeadPatterns],
        autoAssignToCreator: board.autoAssignToCreator ?? false,
        baseBranch: repositoryBaseBranches[0]?.baseBranch ?? null,
        defaultTaskType: board.defaultTaskType ?? "task",
        id: board.id,
        isDevelopment: board.isDevelopment ?? false,
        mergeTargetColumnId:
            board.mergeTargetMode === "column"
                ? (board.mergeTargetColumnId ?? null)
                : null,
        mergeTargetMode: board.mergeTargetMode ?? "last_column",
        name: board.name,
        position: board.position,
        projectId: board.projectId,
        repositoryBaseBranches,
    };
}

function requireBoard(boardId: string): GuestBoard {
    const sandbox = getGuestSandbox();
    if (!sandbox) {
        throw new Error("No Guest Session");
    }
    const board = sandbox.boards.find((item) => item.id === boardId);
    if (!board) {
        throw new Error("Board not found");
    }
    return board;
}

/**
 * One Base branch row per Project Repository, like `boards_sync_repositories`:
 * the per-Repository value when given, else the shared one, else the
 * Repository's default branch.
 */
function seedBaseBranches(
    sandbox: GuestSandbox,
    projectId: string,
    shared?: null | string,
    entries?: readonly BoardRepositoryBaseBranch[]
): GuestBoard["repositoryBaseBranches"] {
    const repositories =
        sandbox.projects.find((item) => item.id === projectId)?.repositories ??
        [];
    return repositories.map((repository) => ({
        baseBranch:
            entries
                ?.find((entry) => entry.repositoryId === repository.id)
                ?.baseBranch.trim() ||
            shared?.trim() ||
            repository.defaultBranch,
        repositoryId: repository.id,
    }));
}

function sortedColumns(board: GuestBoard): GuestBoard["columns"] {
    return [...board.columns].toSorted((a, b) => a.position - b.position);
}

/** Guest Mode Boards adapter — reads/writes the local sandbox; never calls Supabase. */
export const guestBoardsProvider: BoardsProvider = {
    async boardHasTasks(boardId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        return sandbox.tasks.some((task) => task.boardId === boardId);
    },

    async createBoard(projectId, name, input) {
        let created: GuestBoard | undefined;
        const isDevelopment = input.isDevelopment;

        updateGuestSandbox((sandbox) => {
            const repositoryBaseBranches = isDevelopment
                ? seedBaseBranches(
                      sandbox,
                      projectId,
                      input.baseBranch,
                      input.repositoryBaseBranches
                  )
                : [];
            const projectBoards = sandbox.boards.filter(
                (board) => board.projectId === projectId
            );
            let maxPosition = -1;
            for (const board of projectBoards) {
                if (board.position > maxPosition) {
                    maxPosition = board.position;
                }
            }

            created = {
                allowedHeadPatterns: [],
                autoAssignToCreator: false,
                columns: DEFAULT_KANBAN_COLUMNS.map((column, index) => ({
                    id: column.id,
                    isDone: column.isDone,
                    name: column.name,
                    position: index,
                })),
                defaultTaskType: "task",
                id: crypto.randomUUID(),
                isDevelopment,
                mergeTargetColumnId: null,
                mergeTargetMode: "last_column",
                name: name.trim() || "Board",
                position: maxPosition + 1,
                projectId,
                repositoryBaseBranches,
            };
            sandbox.boards.push(created);
        });

        if (!created) {
            throw new Error("Failed to create board");
        }
        return mapBoard(created);
    },

    async createBoardColumn(_projectId, boardId, name) {
        const id = `col_${crypto.randomUUID().slice(0, 8)}`;

        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            let maxPosition = -1;
            for (const column of board.columns) {
                if (column.position > maxPosition) {
                    maxPosition = column.position;
                }
            }
            board.columns.push({
                id,
                isDone: false,
                name,
                position: maxPosition + 1,
            });
        });

        return id;
    },

    async deleteBoard(boardId) {
        updateGuestSandbox((sandbox) => {
            const index = sandbox.boards.findIndex(
                (board) => board.id === boardId
            );
            if (index === -1) {
                throw new Error("Board not found");
            }
            sandbox.boards.splice(index, 1);
            sandbox.tasks = sandbox.tasks.filter(
                (task) => task.boardId !== boardId
            );
            sandbox.sprints = sandbox.sprints.filter(
                (sprint) => sprint.boardId !== boardId
            );
        });
    },

    async deleteBoardColumn(boardId, columnId, moveTasksTo) {
        let moved = 0;
        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            if (board.columns.length <= 1) {
                throw new Error("Cannot delete the last board column");
            }
            if (!board.columns.some((column) => column.id === columnId)) {
                throw new Error("Column not found");
            }
            // Mirrors `delete_board_column`: every Task on the column moves,
            // archived included; no target means the first remaining column.
            const target =
                moveTasksTo ??
                board.columns
                    .toSorted((a, b) => a.position - b.position)
                    .find((column) => column.id !== columnId)?.id;
            if (
                !target ||
                target === columnId ||
                !board.columns.some((column) => column.id === target)
            ) {
                throw new Error("Move target column not found");
            }
            for (const task of sandbox.tasks) {
                if (task.boardId === boardId && task.status === columnId) {
                    task.status = target;
                    moved += 1;
                }
            }

            board.columns = board.columns.filter(
                (column) => column.id !== columnId
            );
            // Mirrors `boards_merge_target_column_deleted`: stop moving on merge.
            if (
                board.mergeTargetMode === "column" &&
                board.mergeTargetColumnId === columnId
            ) {
                board.mergeTargetColumnId = null;
                board.mergeTargetMode = "none";
            }
        });
        return moved;
    },

    async fetchBoard(boardId) {
        return mapBoard(requireBoard(boardId));
    },

    async fetchBoardColumnIds(boardId) {
        return sortedColumns(requireBoard(boardId)).map((column) => column.id);
    },

    async fetchBoardColumns(boardId) {
        return sortedColumns(requireBoard(boardId)).map(
            (column): BoardColumn => ({
                id: column.id,
                isDone: Boolean(column.isDone),
                name: column.name,
            })
        );
    },

    async fetchBoardColumnSummaries(boardId) {
        return guestBoardsProvider.fetchBoardColumns(boardId);
    },

    async fetchProjectBoards(projectId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        return [...sandbox.boards]
            .filter((board) => board.projectId === projectId)
            .toSorted((a, b) => a.position - b.position)
            .map((board) => mapBoard(board));
    },

    async fetchProjectColumns(projectId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        return [...sandbox.boards]
            .filter((board) => board.projectId === projectId)
            .toSorted((a, b) => a.position - b.position)
            .flatMap((board) =>
                sortedColumns(board).map((column): ProjectBoardColumn => ({
                    boardId: board.id,
                    id: column.id,
                    isDone: Boolean(column.isDone),
                    name: column.name,
                }))
            );
    },

    async renameBoardColumn(boardId, columnId, name) {
        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            const column = board.columns.find((item) => item.id === columnId);
            if (!column) {
                throw new Error("Column not found");
            }
            column.name = name;
        });
    },

    async reorderBoardColumns(boardId, columnIds) {
        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            const byId = new Map(
                board.columns.map((column) => [column.id, column])
            );
            if (
                columnIds.length !== board.columns.length ||
                columnIds.some((id) => !byId.has(id))
            ) {
                throw new Error("Invalid column reorder");
            }
            board.columns = columnIds.map((id, index) => ({
                ...byId.get(id)!,
                position: index,
            }));
        });
    },

    async setBoardDoneColumn(boardId, columnId) {
        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            if (
                columnId !== null &&
                !board.columns.some((column) => column.id === columnId)
            ) {
                throw new Error("Column not found");
            }
            for (const column of board.columns) {
                column.isDone = column.id === columnId;
            }
        });
    },

    async updateBoard(boardId, patch) {
        let updated: GuestBoard | undefined;
        const normalized = normalizeBoardDevelopmentPatch(patch);

        updateGuestSandbox((sandbox) => {
            const board = sandbox.boards.find((item) => item.id === boardId);
            if (!board) {
                throw new Error("Board not found");
            }
            if (patch.name !== undefined) {
                board.name = patch.name;
            }
            const wasDevelopment = board.isDevelopment ?? false;
            if (normalized.is_development !== undefined) {
                if (normalized.is_development && !wasDevelopment) {
                    board.repositoryBaseBranches = seedBaseBranches(
                        sandbox,
                        board.projectId
                    );
                }
                board.isDevelopment = normalized.is_development;
                if (!normalized.is_development) {
                    board.repositoryBaseBranches = [];
                }
            }
            // Only rows of a Repository the Board already holds are written.
            if (
                (normalized.is_development ?? wasDevelopment) &&
                normalized.repository_base_branches
            ) {
                for (const entry of normalized.repository_base_branches) {
                    const row = board.repositoryBaseBranches.find(
                        (item) => item.repositoryId === entry.repositoryId
                    );
                    if (row && entry.baseBranch.trim()) {
                        row.baseBranch = entry.baseBranch.trim();
                    }
                }
            }
            if (normalized.allowed_head_patterns !== undefined) {
                board.allowedHeadPatterns = [
                    ...normalized.allowed_head_patterns,
                ];
            }
            if (normalized.merge_target_mode !== undefined) {
                board.mergeTargetMode = normalized.merge_target_mode;
            }
            if (normalized.merge_target_column_id !== undefined) {
                if (
                    normalized.merge_target_column_id !== null &&
                    !board.columns.some(
                        (column) =>
                            column.id === normalized.merge_target_column_id
                    )
                ) {
                    throw new Error("Merge target column not found");
                }
                board.mergeTargetColumnId = normalized.merge_target_column_id;
            }
            if (patch.default_task_type !== undefined) {
                board.defaultTaskType = patch.default_task_type;
            }
            if (patch.auto_assign_to_creator !== undefined) {
                board.autoAssignToCreator = patch.auto_assign_to_creator;
            }
            if (patch.position !== undefined) {
                board.position = patch.position;
            }
            updated = board;
        });

        if (!updated) {
            throw new Error("Board not found");
        }
        return mapBoard(updated);
    },
};
