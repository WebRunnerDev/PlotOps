import { QueryClient } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { boardKeys } from "@/entities/board";

import {
    invalidateBoardColumns,
    invalidateBoardSetChange,
    invalidateProjectBoards,
} from "./invalidate-boards";

const projectId = "proj_1";
const boardId = "board_1";

/** Sibling-module key shapes — literals so boards stays a leaf (ADR-0009). */
const labelsProjectKey = ["labels", "project", projectId] as const;
const tasksBoardKey = ["tasks", "board", projectId, boardId] as const;

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("boards feature query seam", () => {
    it("owns Board list and columns keys distinct from Labels and Board Tasks", () => {
        expect(boardKeys.list(projectId)).toEqual([
            "boards",
            "list",
            projectId,
        ]);
        expect(boardKeys.columns(projectId, boardId)).toEqual([
            "boards",
            "columns",
            projectId,
            boardId,
        ]);

        const keys = [
            boardKeys.list(projectId).join("/"),
            boardKeys.columns(projectId, boardId).join("/"),
            labelsProjectKey.join("/"),
            tasksBoardKey.join("/"),
        ];
        expect(new Set(keys).size).toBe(4);
    });

    it("column invalidation marks only the columns query stale", () => {
        const queryClient = new QueryClient({
            defaultOptions: {
                queries: { retry: false },
            },
        });

        const listKey = boardKeys.list(projectId);
        const columnsKey = boardKeys.columns(projectId, boardId);

        queryClient.setQueryData(listKey, [
            {
                allowedHeadPatterns: [],
                autoAssignToCreator: false,
                baseBranch: "main",
                defaultTaskType: "task",
                id: boardId,
                isDevelopment: true,
                name: "Main",
                position: 0,
                projectId,
            },
        ]);
        queryClient.setQueryData(columnsKey, [{ id: "todo", name: "Todo" }]);
        queryClient.setQueryData(labelsProjectKey, []);
        queryClient.setQueryData(tasksBoardKey, {
            taskPositions: new Map(),
            tasks: [],
        });

        invalidateBoardColumns(queryClient, projectId);

        expect(queryClient.getQueryState(columnsKey)?.isInvalidated).toBe(true);
        expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(false);
        expect(queryClient.getQueryState(labelsProjectKey)?.isInvalidated).toBe(
            false
        );
        expect(queryClient.getQueryState(tasksBoardKey)?.isInvalidated).toBe(
            false
        );
    });

    it("Board list invalidation marks only the list query stale", () => {
        const queryClient = new QueryClient({
            defaultOptions: {
                queries: { retry: false },
            },
        });

        const listKey = boardKeys.list(projectId);
        const columnsKey = boardKeys.columns(projectId, boardId);

        queryClient.setQueryData(listKey, []);
        queryClient.setQueryData(columnsKey, [{ id: "todo", name: "Todo" }]);
        queryClient.setQueryData(tasksBoardKey, {
            taskPositions: new Map(),
            tasks: [],
        });

        invalidateProjectBoards(queryClient, projectId);

        expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
        expect(queryClient.getQueryState(columnsKey)?.isInvalidated).toBe(
            false
        );
        expect(queryClient.getQueryState(tasksBoardKey)?.isInvalidated).toBe(
            false
        );
    });
});

// The Project-wide columns key does not name its Boards, so adding a Board
// does not change it; Guest Mode has no Realtime to refresh it (TASK-200).
describe("Board added or deleted", () => {
    it("marks the Board list and the Project-wide columns stale", () => {
        const queryClient = new QueryClient();
        const listKey = boardKeys.list(projectId);
        const projectColumnsKey = boardKeys.projectColumns(projectId);
        queryClient.setQueryData(listKey, []);
        queryClient.setQueryData(projectColumnsKey, []);

        invalidateBoardSetChange(queryClient, projectId);

        expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
        expect(
            queryClient.getQueryState(projectColumnsKey)?.isInvalidated
        ).toBe(true);
    });

    it("is what Board create and delete run on success", () => {
        const source = readFileSync(
            path.join(dirname, "use-project-boards.ts"),
            "utf8"
        );

        expect(source.match(/invalidateBoardSetChange\(/g)).toHaveLength(2);
    });
});

describe("boards settings seam", () => {
    it("Board switcher and Board settings work without BoardProvider", () => {
        for (const [file, component] of [
            ["board-switcher.tsx", "BoardSwitcher"],
            ["project-boards-settings.tsx", "ProjectBoardsSettings"],
            ["board-settings-card.tsx", "BoardSettingsCard"],
            ["board-settings-fields.tsx", "BoardSettingsSection"],
            ["repository-base-branch-fields.tsx", "RepositoryBaseBranchFields"],
        ] as const) {
            const source = readFileSync(
                path.join(dirname, "../ui", file),
                "utf8"
            );
            expect(source).toContain(`export function ${component}(`);
            expect(source).not.toMatch(/\bBoardProvider\b/);
            expect(source).not.toMatch(/\buseBoard\b/);
            expect(source).not.toMatch(/\buseBoardContext\b/);
        }
    });
});
