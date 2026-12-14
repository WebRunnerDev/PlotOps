import type { RealtimeChannel } from "@supabase/supabase-js";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { BoardColumn } from "@/features/boards/model/types";

import { isColumnNameTaken } from "@/entities/board-column";
import { orderColumnsByIds } from "@/features/boards/api/board-mappers";
import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import { boardColumnsQuery } from "@/features/boards/model/board-columns-query";
import { invalidateBoardColumns } from "@/features/boards/model/invalidate-boards";
import { boardKeys } from "@/features/boards/model/query-keys";
import { isGuest } from "@/features/guest-mode";
import { catchUpAfterReconnect } from "@/shared/api/realtime-catch-up";
import { supabase } from "@/shared/api/supabase";
import { toQueryLoad } from "@/shared/lib/query-load-view";

/** Ref-count Realtime channels so multiple mounts share one `board_columns` subscription. */
const columnChannels = new Map<
    string,
    { channel: RealtimeChannel; subscribers: number }
>();

export function useBoardColumns(projectId: string, boardId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const dragGestureColumnsReference = useRef<BoardColumn[] | null>(null);
    const guest = isGuest();
    const boardsProvider = resolveBoardsProvider(guest);

    const columnsQuery = useQuery({
        ...boardColumnsQuery(boardsProvider, projectId, boardId),
        enabled: Boolean(projectId && boardId),
    });

    useEffect(() => {
        if (!projectId || guest) return;

        return subscribeBoardColumnsChannel(projectId, () => {
            invalidateBoardColumns(queryClient, projectId);
        });
    }, [guest, projectId, queryClient]);

    const addColumnMutation = useMutation({
        mutationFn: (name: string) =>
            boardsProvider.createBoardColumn(projectId, boardId, name),
        onError: () => {
            toast.error(t("columns.addFailed"));
        },
        onSuccess: () => {
            invalidateBoardColumns(queryClient, projectId);
        },
    });

    const renameColumnMutation = useMutation({
        mutationFn: ({ columnId, name }: { columnId: string; name: string }) =>
            boardsProvider.renameBoardColumn(boardId, columnId, name),
        onError: () => {
            toast.error(t("columns.renameFailed"));
        },
        onSuccess: () => {
            invalidateBoardColumns(queryClient, projectId);
        },
    });

    const setDoneColumnMutation = useMutation({
        mutationFn: (columnId: null | string) =>
            boardsProvider.setBoardDoneColumn(boardId, columnId),
        onError: () => {
            toast.error(t("columns.setDoneFailed"));
        },
        onSuccess: () => {
            invalidateBoardColumns(queryClient, projectId);
        },
    });

    const deleteColumnMutation = useMutation({
        mutationFn: ({
            columnId,
            moveTasksTo,
        }: {
            columnId: string;
            moveTasksTo?: string;
        }) => boardsProvider.deleteBoardColumn(boardId, columnId, moveTasksTo),
        onError: () => {
            toast.error(t("columns.deleteFailed"));
        },
        onSuccess: () => {
            invalidateBoardColumns(queryClient, projectId);
        },
    });

    const reorderColumnsMutation = useMutation({
        mutationFn: (columnIds: string[]) =>
            boardsProvider.reorderBoardColumns(boardId, columnIds),
        onError: () => {
            toast.error(t("columns.reorderFailed"));
        },
        onSettled: () => {
            invalidateBoardColumns(queryClient, projectId);
        },
    });

    const columns = columnsQuery.data ?? [];

    const applyColumnOrder = (
        activeId: string,
        overId: string,
        persist: boolean
    ) => {
        const currentColumns =
            queryClient.getQueryData<BoardColumn[]>(
                boardKeys.columns(projectId, boardId)
            ) ?? columns;
        const oldIndex = currentColumns.findIndex(
            (column) => column.id === activeId
        );
        const newIndex = currentColumns.findIndex(
            (column) => column.id === overId
        );
        if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
            return;
        }

        if (!persist && !dragGestureColumnsReference.current) {
            dragGestureColumnsReference.current = currentColumns;
        }

        const next = [...currentColumns];
        const [moved] = next.splice(oldIndex, 1);
        if (!moved) return;
        next.splice(newIndex, 0, moved);

        const ordered = next.map((column) => column.id);
        queryClient.setQueryData<BoardColumn[]>(
            boardKeys.columns(projectId, boardId),
            (current) =>
                current
                    ? orderColumnsByIds(current, ordered)
                    : orderColumnsByIds(currentColumns, ordered)
        );

        if (!persist) return;

        const previous = dragGestureColumnsReference.current ?? currentColumns;
        reorderColumnsMutation.mutate(ordered, {
            onError: () => {
                queryClient.setQueryData(
                    boardKeys.columns(projectId, boardId),
                    previous
                );
            },
        });
        dragGestureColumnsReference.current = null;
    };

    const load = toQueryLoad(columnsQuery);

    return {
        addColumn: (name: string) => addColumnMutation.mutateAsync(name),
        columns,
        columnsError: columnsQuery.isError,
        /** True once columns have been fetched (including an empty list). */
        columnsReady: load.hasData,
        commitColumnDragGesture: () => {
            const previous = dragGestureColumnsReference.current;
            if (!previous) return;

            const current = queryClient.getQueryData<BoardColumn[]>(
                boardKeys.columns(projectId, boardId)
            );
            dragGestureColumnsReference.current = null;
            if (!current) return;

            const ordered = current.map((column) => column.id);
            const previousIds = previous.map((column) => column.id);
            if (ordered.join("\0") === previousIds.join("\0")) return;

            reorderColumnsMutation.mutate(ordered, {
                onError: () => {
                    queryClient.setQueryData(
                        boardKeys.columns(projectId, boardId),
                        previous
                    );
                },
            });
        },
        /** Resolves to the number of Tasks moved, or undefined when refused. */
        deleteColumn: async (
            columnId: string,
            moveTasksTo?: string
        ): Promise<number | undefined> => {
            if (columns.length <= 1) return undefined;
            return deleteColumnMutation.mutateAsync({ columnId, moveTasksTo });
        },
        error: columnsQuery.error ?? null,
        isLoading: columnsQuery.isLoading,
        /** The columns request for `resolveQueryLoadView` (`@/shared/lib/query-load-view`). */
        load,
        /** Retry after a load error. */
        refetch: () => columnsQuery.refetch(),
        renameColumn: async (columnId: string, name: string) => {
            const trimmed = name.trim();
            if (!trimmed) return false;
            if (isColumnNameTaken(trimmed, columnId, columns, t)) return false;
            await renameColumnMutation.mutateAsync({
                columnId,
                name: trimmed,
            });
            return true;
        },
        reorderColumns: (
            activeId: string,
            overId: string,
            options?: { persist?: boolean }
        ) => {
            applyColumnOrder(activeId, overId, options?.persist ?? true);
        },
        rollbackColumnDragGesture: () => {
            const previous = dragGestureColumnsReference.current;
            dragGestureColumnsReference.current = null;
            if (!previous) return;
            queryClient.setQueryData(
                boardKeys.columns(projectId, boardId),
                previous
            );
        },
        /**
         * Marks `columnId` as the board Done column. Passing the current Done
         * column id again clears Done (Close falls back to rightmost).
         */
        setDoneColumn: async (columnId: string) => {
            const currentDone = columns.find((column) => column.isDone);
            const nextId = currentDone?.id === columnId ? null : columnId;
            await setDoneColumnMutation.mutateAsync(nextId);
        },
    };
}

function releaseBoardColumnsChannel(projectId: string) {
    const entry = columnChannels.get(projectId);
    if (!entry) return;
    entry.subscribers -= 1;
    if (entry.subscribers > 0) return;
    void supabase.removeChannel(entry.channel);
    columnChannels.delete(projectId);
}

function subscribeBoardColumnsChannel(
    projectId: string,
    onColumnsChange: () => void
): () => void {
    const existing = columnChannels.get(projectId);
    if (existing) {
        existing.subscribers += 1;
        return () => releaseBoardColumnsChannel(projectId);
    }

    const channel = supabase
        .channel(`board-columns:${projectId}:${crypto.randomUUID()}`)
        .on(
            "postgres_changes",
            {
                event: "*",
                filter: `project_id=eq.${projectId}`,
                schema: "public",
                table: "board_columns",
            },
            onColumnsChange
        )
        .subscribe(catchUpAfterReconnect(onColumnsChange));

    columnChannels.set(projectId, { channel, subscribers: 1 });
    return () => releaseBoardColumnsChannel(projectId);
}
