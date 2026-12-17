import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createElement, type PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { taskKeys } from "@/entities/task";

import {
    BOARD_ID,
    boardCacheOf,
    openChannels,
    PROJECT_ID,
    provider,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
} from "./board-tasks.test-helper";
import { useArchiveTasks } from "./use-archive-tasks";
import { useCreateTask } from "./use-create-task";
import { useDeleteTasks } from "./use-delete-tasks";
import { useMoveTaskToBoard } from "./use-move-task-to-board";
import { useMoveTasks } from "./use-move-tasks";
import { useSubtaskMutations } from "./use-subtask-mutations";
import { useTaskLinkMutations } from "./use-task-link-mutations";
import { useUpdateTask } from "./use-update-task";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

const WRITE_HOOKS: [
    name: string,
    useHook: (projectId: string, boardId: string) => unknown,
][] = [
    ["useArchiveTasks", useArchiveTasks],
    ["useCreateTask", useCreateTask],
    ["useDeleteTasks", useDeleteTasks],
    ["useMoveTaskToBoard", useMoveTaskToBoard],
    ["useMoveTasks", useMoveTasks],
    ["useSubtaskMutations", useSubtaskMutations],
    ["useTaskLinkMutations", useTaskLinkMutations],
    ["useUpdateTask", useUpdateTask],
];

describe("a hook that writes Tasks, mounted on its own", () => {
    it.each(WRITE_HOOKS)(
        "%s loads no Board, subscribes to nothing and does not render again when the Board changes",
        async (_name, useHook) => {
            const client = new QueryClient();
            let renders = 0;
            renderHook(
                () => {
                    renders += 1;
                    return useHook(PROJECT_ID, BOARD_ID);
                },
                {
                    wrapper: ({ children }: PropsWithChildren) =>
                        createElement(
                            QueryClientProvider,
                            { client },
                            children
                        ),
                }
            );
            await settle();
            const mounted = renders;

            client.setQueryData(
                taskKeys.board(PROJECT_ID, BOARD_ID),
                boardCacheOf([task("a")])
            );
            await settle();

            for (const request of Object.values(provider)) {
                expect(request).not.toHaveBeenCalled();
            }
            expect(openChannels()).toHaveLength(0);
            expect(renders).toBe(mounted);
        }
    );
});
