import type { StateCreator } from "zustand";

import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { savedStateOptions } from "@/shared/lib/saved-state";

export type BoardCompletedVisibilityState = {
    hideCompleted: (boardId: string) => boolean;
    hideCompletedByBoardId: Record<string, boolean>;
    setHideCompleted: (boardId: string, hide: boolean) => void;
};

export const createBoardCompletedVisibilityStoreState: StateCreator<
    BoardCompletedVisibilityState,
    [],
    [],
    BoardCompletedVisibilityState
> = (set, get) => ({
    hideCompleted: (boardId) => get().hideCompletedByBoardId[boardId] === true,
    hideCompletedByBoardId: {},
    setHideCompleted: (boardId, hide) =>
        set((state) => {
            if (!hide) {
                if (!(boardId in state.hideCompletedByBoardId)) {
                    return state;
                }
                const next = { ...state.hideCompletedByBoardId };
                delete next[boardId];
                return { hideCompletedByBoardId: next };
            }
            return {
                hideCompletedByBoardId: {
                    ...state.hideCompletedByBoardId,
                    [boardId]: true,
                },
            };
        }),
});

export const useBoardCompletedVisibilityStore =
    create<BoardCompletedVisibilityState>()(
        persist(
            createBoardCompletedVisibilityStoreState,
            savedStateOptions({
                name: "plotops:board-hide-completed",
                partialize: (state) => ({
                    hideCompletedByBoardId: state.hideCompletedByBoardId,
                }),
                schema: z.object({
                    hideCompletedByBoardId: z.record(z.string(), z.boolean()),
                }),
            })
        )
    );
