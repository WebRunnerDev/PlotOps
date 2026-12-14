import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type {
    CreateBoardInput,
    UpdateBoardPatch,
} from "@/features/boards/model/types";

import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import {
    invalidateBoardSetChange,
    invalidateProjectBoards,
} from "@/features/boards/model/invalidate-boards";
import { boardKeys } from "@/features/boards/model/query-keys";
import { isGuest } from "@/features/guest-mode";

export function useBoardMutations(projectId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const boardsProvider = resolveBoardsProvider(isGuest());

    const invalidate = () => {
        invalidateProjectBoards(queryClient, projectId);
    };

    const createMutation = useMutation({
        mutationFn: ({
            input,
            name,
        }: {
            input: CreateBoardInput;
            name: string;
        }) => boardsProvider.createBoard(projectId, name, input),
        onError: () => {
            toast.error(t("boards.createFailed"));
        },
        onSuccess: () => {
            invalidateBoardSetChange(queryClient, projectId);
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({
            boardId,
            patch,
        }: {
            boardId: string;
            patch: UpdateBoardPatch;
        }) => boardsProvider.updateBoard(boardId, patch),
        onError: () => {
            toast.error(t("boards.updateFailed"));
        },
        onSuccess: () => {
            invalidate();
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (boardId: string) => boardsProvider.deleteBoard(boardId),
        onSuccess: () => {
            invalidateBoardSetChange(queryClient, projectId);
        },
    });

    return {
        createBoard: (name: string, input: CreateBoardInput) =>
            createMutation.mutateAsync({ input, name }),
        deleteBoard: (boardId: string) => deleteMutation.mutateAsync(boardId),
        isCreating: createMutation.isPending,
        isDeleting: deleteMutation.isPending,
        isUpdating: updateMutation.isPending,
        updateBoard: (boardId: string, patch: UpdateBoardPatch) =>
            updateMutation.mutateAsync({ boardId, patch }),
    };
}

export function useProjectBoards(projectId: string) {
    const provider = resolveBoardsProvider(isGuest());

    return useQuery({
        enabled: Boolean(projectId),
        queryFn: () => provider.fetchProjectBoards(projectId),
        queryKey: boardKeys.list(projectId),
    });
}
