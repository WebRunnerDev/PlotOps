import type { StateCreator } from "zustand";

import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { savedStateOptions } from "@/shared/lib/saved-state";

/**
 * Last Repository each viewer chose for Create branch / PR on each Board
 * (ADR 0035 — there is no primary Repository). Keyed by `userId:boardId`.
 */
export type GitLinkRepositoryState = {
    lastRepositoryId: (
        userId: string | undefined,
        boardId: string
    ) => string | undefined;
    lastRepositoryIdByKey: Record<string, string>;
    setLastRepositoryId: (
        userId: string | undefined,
        boardId: string,
        repositoryId: string
    ) => void;
};

function gitLinkRepositoryKey(
    userId: string | undefined,
    boardId: string
): string {
    return `${userId ?? "anon"}:${boardId}`;
}

export const createGitLinkRepositoryStoreState: StateCreator<
    GitLinkRepositoryState,
    [],
    [],
    GitLinkRepositoryState
> = (set, get) => ({
    lastRepositoryId: (userId, boardId) =>
        get().lastRepositoryIdByKey[gitLinkRepositoryKey(userId, boardId)],
    lastRepositoryIdByKey: {},
    setLastRepositoryId: (userId, boardId, repositoryId) =>
        set((state) => {
            const key = gitLinkRepositoryKey(userId, boardId);
            if (state.lastRepositoryIdByKey[key] === repositoryId) {
                return state;
            }
            return {
                lastRepositoryIdByKey: {
                    ...state.lastRepositoryIdByKey,
                    [key]: repositoryId,
                },
            };
        }),
});

export const useGitLinkRepositoryStore = create<GitLinkRepositoryState>()(
    persist(
        createGitLinkRepositoryStoreState,
        savedStateOptions({
            name: "plotops:git-link-repository",
            partialize: (state) => ({
                lastRepositoryIdByKey: state.lastRepositoryIdByKey,
            }),
            schema: z.object({
                lastRepositoryIdByKey: z.record(z.string(), z.string()),
            }),
        })
    )
);
