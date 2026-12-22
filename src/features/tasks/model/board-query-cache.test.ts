import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { Task } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { ProjectLabel } from "@/features/labels";

import { taskKeys } from "@/entities/task";
import { boardKeys } from "@/features/boards";
import { labelKeys } from "@/features/labels";

import {
    composeProjectBoard,
    getBoardSnapshot,
    invalidateBoardWorkspaceSlice,
    invalidateTasksSlice,
    setTasksCache,
} from "./board-query-cache";

const projectId = "proj_1";
const boardId = "board_1";

const columns: BoardColumn[] = [
    { id: "todo", isDone: false, name: "Todo" },
    { id: "done", isDone: true, name: "Done" },
];

const labels: ProjectLabel[] = [
    {
        color: "blue",
        id: "label_1",
        name: "Bug",
        projectId,
    },
];

const tasks: Task[] = [
    {
        boardId,
        createdAt: "2026-01-01T00:00:00.000Z",
        id: "task_1",
        key: "TASK-1",
        labelIds: ["label_1"],
        status: "todo",
        title: "Ship split",
        type: "task",
    },
];

describe("board workspace query cache seam", () => {
    it("keeps columns, Labels, and Tasks under distinct query keys", () => {
        expect(boardKeys.columns(projectId, boardId)).toEqual([
            "boards",
            "columns",
            projectId,
            boardId,
        ]);
        expect(labelKeys.project(projectId)).toEqual([
            "labels",
            "project",
            projectId,
        ]);
        expect(taskKeys.board(projectId, boardId)).toEqual([
            "tasks",
            "board",
            projectId,
            boardId,
        ]);
        expect(taskKeys.project(projectId)).toEqual([
            "tasks",
            "project",
            projectId,
            false,
        ]);
        expect(taskKeys.project(projectId, true)).toEqual([
            "tasks",
            "project",
            projectId,
            true,
        ]);

        const keys = [
            boardKeys.columns(projectId, boardId).join("/"),
            labelKeys.project(projectId).join("/"),
            taskKeys.board(projectId, boardId).join("/"),
            taskKeys.project(projectId).join("/"),
        ];
        expect(new Set(keys).size).toBe(4);
    });

    it("composes a ProjectBoard façade from the three slices", () => {
        const taskPositions = new Map([["task_1", 0]]);
        const board = composeProjectBoard(columns, labels, {
            taskPositions,
            tasks,
        });

        expect(board.columns).toBe(columns);
        expect(board.labels).toBe(labels);
        expect(board.tasks).toBe(tasks);
        expect(board.taskPositions.get("task_1")).toBe(0);
    });

    it("invalidates one slice without clearing the others", async () => {
        const queryClient = new QueryClient({
            defaultOptions: {
                queries: { retry: false },
            },
        });

        const columnsKey = boardKeys.columns(projectId, boardId);
        const labelsKey = labelKeys.project(projectId);
        const tasksKey = taskKeys.board(projectId, boardId);

        queryClient.setQueryData(columnsKey, columns);
        queryClient.setQueryData(labelsKey, labels);
        queryClient.setQueryData(tasksKey, {
            taskPositions: new Map([["task_1", 0]]),
            tasks,
        });

        expect(
            getBoardSnapshot(queryClient, projectId, boardId)?.tasks
        ).toHaveLength(1);

        invalidateBoardWorkspaceSlice(queryClient, projectId, "labels");

        expect(queryClient.getQueryState(columnsKey)?.isInvalidated).toBe(
            false
        );
        expect(queryClient.getQueryState(labelsKey)?.isInvalidated).toBe(true);
        expect(queryClient.getQueryState(tasksKey)?.isInvalidated).toBe(false);

        // Cached data remains until refetch — only the labels slice is marked stale
        expect(queryClient.getQueryData(columnsKey)).toEqual(columns);
        expect(queryClient.getQueryData(tasksKey)).toMatchObject({ tasks });
    });

    it("marks the Project's 'Board holds Tasks' answers stale with the Tasks slice", async () => {
        const queryClient = new QueryClient();
        const hasTasksKey = taskKeys.boardHasTasks(projectId, boardId);
        const otherProjectKey = taskKeys.boardHasTasks("proj_2", boardId);
        queryClient.setQueryData(hasTasksKey, false);
        queryClient.setQueryData(otherProjectKey, false);

        await invalidateTasksSlice(queryClient, projectId);

        expect(queryClient.getQueryState(hasTasksKey)?.isInvalidated).toBe(
            true
        );
        expect(queryClient.getQueryState(otherProjectKey)?.isInvalidated).toBe(
            false
        );
    });

    it("marks every Team Tasks list stale with the Tasks slice", async () => {
        const queryClient = new QueryClient();
        const teamKey = taskKeys.team("team_1");
        const otherTeamKey = taskKeys.team("team_2");
        queryClient.setQueryData(teamKey, tasks);
        queryClient.setQueryData(otherTeamKey, []);

        await invalidateTasksSlice(queryClient, projectId);

        expect(queryClient.getQueryState(teamKey)?.isInvalidated).toBe(true);
        expect(queryClient.getQueryState(otherTeamKey)?.isInvalidated).toBe(
            true
        );
    });

    it("writes optimistic Task updates into the tasks cache only", () => {
        const queryClient = new QueryClient();

        queryClient.setQueryData(
            boardKeys.columns(projectId, boardId),
            columns
        );
        queryClient.setQueryData(labelKeys.project(projectId), labels);
        queryClient.setQueryData(taskKeys.board(projectId, boardId), {
            taskPositions: new Map([["task_1", 0]]),
            tasks,
        });

        setTasksCache(queryClient, projectId, boardId, (current) => ({
            ...current,
            tasks: current.tasks.map((task) =>
                task.id === "task_1"
                    ? { ...task, status: "done" as const }
                    : task
            ),
        }));

        const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
        expect(snapshot?.tasks[0]?.status).toBe("done");
        expect(
            queryClient.getQueryData<typeof columns>(
                boardKeys.columns(projectId, boardId)
            )
        ).toEqual(columns);
        expect(queryClient.getQueryData(labelKeys.project(projectId))).toEqual(
            labels
        );
    });
});
