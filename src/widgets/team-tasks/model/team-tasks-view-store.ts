import type { StateCreator } from "zustand";

import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { savedStateOptions } from "@/shared/lib/saved-state";

import {
    DEFAULT_TEAM_TASKS_PREFERENCES,
    TEAM_TASKS_GROUP_BY,
    TEAM_TASKS_SORT_FIELDS,
    type TeamTasksPreferences,
} from "./team-tasks-view";

export type TeamTasksViewState = {
    byTeamId: Record<string, Partial<TeamTasksPreferences>>;
    setPreferences: (
        teamId: string,
        patch: Partial<TeamTasksPreferences>
    ) => void;
};

/** Stored preferences over the defaults — tolerates older, partial entries. */
export function resolveTeamTasksPreferences(
    stored: Partial<TeamTasksPreferences> | undefined
): TeamTasksPreferences {
    return { ...DEFAULT_TEAM_TASKS_PREFERENCES, ...stored };
}

export const createTeamTasksViewStoreState: StateCreator<
    TeamTasksViewState,
    [],
    [],
    TeamTasksViewState
> = (set) => ({
    byTeamId: {},
    setPreferences: (teamId, patch) =>
        set((state) => ({
            byTeamId: {
                ...state.byTeamId,
                [teamId]: { ...state.byTeamId[teamId], ...patch },
            },
        })),
});

/** Entries may be partial: only what the viewer changed is saved. */
const savedTeamTasksViewSchema = z.object({
    byTeamId: z.record(
        z.string(),
        z
            .object({
                assignee: z.string(),
                groupBy: z.enum(TEAM_TASKS_GROUP_BY),
                hideDone: z.boolean(),
                projectIds: z.array(z.string()),
                sort: z.object({
                    direction: z.enum(["asc", "desc"]),
                    field: z.enum(TEAM_TASKS_SORT_FIELDS),
                }),
            })
            .partial()
    ),
});

export const useTeamTasksViewStore = create<TeamTasksViewState>()(
    persist(
        createTeamTasksViewStoreState,
        savedStateOptions({
            name: "plotops:team-tasks-view",
            partialize: (state) => ({ byTeamId: state.byTeamId }),
            schema: savedTeamTasksViewSchema,
        })
    )
);
