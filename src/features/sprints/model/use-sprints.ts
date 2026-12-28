import {
    skipToken,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";

import type { BoardTasksCache } from "@/entities/task";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveSprintsProvider } from "@/features/sprints/api/resolve-sprints-provider";
import { boardSprintsQuery } from "@/features/sprints/model/board-sprints-query";
import { createMutationQueue } from "@/features/sprints/model/create-mutation-queue";
import { invalidateSprintBoardCaches } from "@/features/sprints/model/invalidate-sprint-board";
import { planSprintMembershipMove } from "@/features/sprints/model/plan-sprint-membership-move";
import { sprintKeys } from "@/features/sprints/model/query-keys";
import { showSprintMembershipMove } from "@/features/sprints/model/show-sprint-membership-move";
import { type TasksCacheRollback } from "@/features/tasks";

export function useBoardSprints(boardId: string) {
    const provider = resolveSprintsProvider(isGuest());

    return useQuery({
        ...boardSprintsQuery(provider, boardId),
        enabled: Boolean(boardId),
    });
}

export function useSprintEvents(sprintId: string | undefined) {
    const provider = resolveSprintsProvider(isGuest());

    return useQuery({
        queryFn: sprintId
            ? () => provider.fetchSprintEvents(sprintId)
            : skipToken,
        queryKey: sprintKeys.events(sprintId ?? ""),
    });
}

export function useSprintMutations(projectId: string, boardId: string) {
    const queryClient = useQueryClient();
    const provider = resolveSprintsProvider(isGuest());
    const moveQueueReference = useRef(createMutationQueue());

    const createDraft = useMutation({
        mutationFn: ({ goal, name }: { goal?: string; name: string }) =>
            provider.createDraftSprint(boardId, projectId, name, goal),
        onSuccess: () =>
            invalidateSprintBoardCaches(queryClient, projectId, boardId),
    });

    const renameDraft = useMutation({
        mutationFn: ({
            goal,
            name,
            sprintId,
        }: {
            goal?: null | string;
            name?: string;
            sprintId: string;
        }) => provider.updateDraftSprint(sprintId, { goal, name }),
        onSuccess: () =>
            invalidateSprintBoardCaches(queryClient, projectId, boardId),
    });

    const removeDraft = useMutation({
        mutationFn: (sprintId: string) =>
            provider.deleteEmptyDraftSprint(sprintId),
        onSuccess: () =>
            invalidateSprintBoardCaches(queryClient, projectId, boardId),
    });

    const removePast = useMutation({
        mutationFn: (sprintId: string) => provider.deletePastSprint(sprintId),
        onSuccess: (_data, sprintId) => {
            invalidateSprintBoardCaches(queryClient, projectId, boardId);
            queryClient.removeQueries({
                queryKey: sprintKeys.events(sprintId),
            });
        },
    });

    const moveTask = useMutation({
        mutationFn: ({
            sprintId,
            sprintPosition,
            taskId,
        }: {
            sprintId: null | string;
            sprintPosition: null | number;
            taskId: string;
        }) => provider.assignTaskToSprint(taskId, sprintId, sprintPosition),
        onSuccess: () =>
            invalidateSprintBoardCaches(queryClient, projectId, boardId),
    });

    const moveTasks = useMutation<
        void,
        Error,
        Array<{
            sprintId: null | string;
            sprintPosition: null | number;
            taskId: string;
        }>,
        { rollback: TasksCacheRollback }
    >({
        mutationFn: (updates) => provider.assignTasksToSprint(updates),
        // Undo only this move: another edit still in flight stays (#444 CL-3).
        onError: (_error, _updates, context) => context?.rollback(),
        // showSprintMembershipMove cancels the Board fetch before its edit.
        onMutate: (updates) => ({
            rollback: showSprintMembershipMove(
                queryClient,
                projectId,
                boardId,
                updates
            ),
        }),
        onSettled: (_data, _error, _updates, context) => {
            context?.rollback.settle();
            invalidateSprintBoardCaches(queryClient, projectId, boardId);
        },
    });

    const moveTasksToSprint = (
        taskIds: readonly string[],
        targetSprintId: null | string
    ) =>
        moveQueueReference.current.enqueue(async () => {
            const cache = queryClient.getQueryData<BoardTasksCache>(
                taskKeys.board(projectId, boardId)
            );
            if (!cache) return [];

            const updates = planSprintMembershipMove({
                targetSprintId,
                taskIds,
                tasks: cache.tasks,
            });
            if (updates.length === 0) return [];

            await moveTasks.mutateAsync(updates);
            return updates;
        });

    const start = useMutation({
        mutationFn: ({
            endsOn,
            sprintId,
            startsOn,
        }: {
            endsOn: string;
            sprintId: string;
            startsOn: string;
        }) => provider.startSprint(sprintId, startsOn, endsOn),
        onSuccess: () =>
            invalidateSprintBoardCaches(queryClient, projectId, boardId),
    });

    const close = useMutation({
        mutationFn: ({
            carryoverByTaskId,
            completedTaskIds,
            sprintId,
        }: {
            carryoverByTaskId: Record<string, null | string>;
            completedTaskIds: string[];
            sprintId: string;
        }) =>
            provider.closeSprint(sprintId, completedTaskIds, carryoverByTaskId),
        onSuccess: (_data, variables) => {
            invalidateSprintBoardCaches(queryClient, projectId, boardId);
            void queryClient.invalidateQueries({
                queryKey: sprintKeys.events(variables.sprintId),
            });
        },
    });

    const cancel = useMutation({
        mutationFn: (sprintId: string) => provider.cancelSprint(sprintId),
        onSuccess: (_data, sprintId) => {
            invalidateSprintBoardCaches(queryClient, projectId, boardId);
            void queryClient.invalidateQueries({
                queryKey: sprintKeys.events(sprintId),
            });
        },
    });

    return {
        cancel,
        close,
        createDraft,
        moveTask,
        moveTasks,
        moveTasksToSprint,
        removeDraft,
        removePast,
        renameDraft,
        start,
    };
}
