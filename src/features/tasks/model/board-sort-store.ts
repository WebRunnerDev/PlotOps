import type { StateCreator } from "zustand";

import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
    type BoardSortPreference,
    DEFAULT_BOARD_SORT,
} from "@/features/tasks/lib/sort-tasks-by-board-sort";
import { savedStateOptions } from "@/shared/lib/saved-state";

export type BoardSortState = {
    byBoardId: Record<string, BoardSortPreference>;
    getBoardSort: (boardId: string) => BoardSortPreference;
    setBoardSort: (boardId: string, sort: BoardSortPreference) => void;
};

export const createBoardSortStoreState: StateCreator<
    BoardSortState,
    [],
    [],
    BoardSortState
> = (set, get) => ({
    byBoardId: {},
    getBoardSort: (boardId) => get().byBoardId[boardId] ?? DEFAULT_BOARD_SORT,
    setBoardSort: (boardId, sort) =>
        set((state) => {
            if (sort.field === "manual") {
                if (!(boardId in state.byBoardId)) {
                    return state;
                }
                const next = { ...state.byBoardId };
                delete next[boardId];
                return { byBoardId: next };
            }
            return {
                byBoardId: {
                    ...state.byBoardId,
                    [boardId]: sort,
                },
            };
        }),
});

const savedBoardSortSchema = z.object({
    byBoardId: z.record(
        z.string(),
        z.union([
            z.object({ field: z.literal("manual") }),
            z.object({
                direction: z.enum(["asc", "desc"]),
                field: z.enum(["created", "deadline", "priority", "title"]),
            }),
        ])
    ),
});

export const useBoardSortStore = create<BoardSortState>()(
    persist(
        createBoardSortStoreState,
        savedStateOptions({
            name: "plotops:board-sort",
            partialize: (state) => ({ byBoardId: state.byBoardId }),
            schema: savedBoardSortSchema,
        })
    )
);
