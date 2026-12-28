import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { savedStateOptions } from "@/shared/lib/saved-state";

type SeenReleaseState = {
    /** Last release whose What's new entry this browser opened. */
    lastSeenVersion: null | string;
    markSeen: (version: string) => void;
};

export const useSeenReleaseStore = create<SeenReleaseState>()(
    persist(
        (set) => ({
            lastSeenVersion: null,
            markSeen: (version) => set({ lastSeenVersion: version }),
        }),
        savedStateOptions({
            name: "plotops:whats-new-seen",
            partialize: (state) => ({ lastSeenVersion: state.lastSeenVersion }),
            schema: z.object({ lastSeenVersion: z.string().nullable() }),
        })
    )
);
