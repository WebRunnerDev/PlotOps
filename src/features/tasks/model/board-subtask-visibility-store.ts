import type { StateCreator } from "zustand";

import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { savedStateOptions } from "@/shared/lib/saved-state";

export type BoardSubtaskVisibilityState = {
    hideSubtasks: (boardId: string) => boolean;
    hideSubtasksByBoardId: Record<string, boolean>;
    setHideSubtasks: (boardId: string, hide: boolean) => void;
};

export const createBoardSubtaskVisibilityStoreState: StateCreator<
    BoardSubtaskVisibilityState,
    [],
    [],
    BoardSubtaskVisibilityState
> = (set, get) => ({
    hideSubtasks: (boardId) => get().hideSubtasksByBoardId[boardId] === true,
    hideSubtasksByBoardId: {},
    setHideSubtasks: (boardId, hide) =>
        set((state) => {
            if (!hide) {
                if (!(boardId in state.hideSubtasksByBoardId)) {
                    return state;
                }
                const next = { ...state.hideSubtasksByBoardId };
                delete next[boardId];
                return { hideSubtasksByBoardId: next };
            }
            return {
                hideSubtasksByBoardId: {
                    ...state.hideSubtasksByBoardId,
                    [boardId]: true,
                },
            };
        }),
});

export const useBoardSubtaskVisibilityStore =
    create<BoardSubtaskVisibilityState>()(
        persist(
            createBoardSubtaskVisibilityStoreState,
            savedStateOptions({
                name: "plotops:board-hide-subtasks",
                partialize: (state) => ({
                    hideSubtasksByBoardId: state.hideSubtasksByBoardId,
                }),
                schema: z.object({
                    hideSubtasksByBoardId: z.record(z.string(), z.boolean()),
                }),
            })
        )
    );
