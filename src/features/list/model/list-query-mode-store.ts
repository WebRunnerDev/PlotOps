import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { savedStateOptions } from "@/shared/lib/saved-state";

/** How the List query is edited: chips (Basic) or the query language (JQL). */
export type ListQueryMode = "basic" | "jql";

type ListQueryModeState = {
    mode: ListQueryMode;
    setMode: (mode: ListQueryMode) => void;
};

/**
 * The mode the viewer last chose, kept in this browser. A query with OR or
 * brackets opens in JQL whatever is kept here: chips cannot show it.
 */
export const useListQueryModeStore = create<ListQueryModeState>()(
    persist(
        (set) => ({
            mode: "basic",
            setMode: (mode) => set({ mode }),
        }),
        savedStateOptions({
            name: "plotops:list-query-mode",
            partialize: (state) => ({ mode: state.mode }),
            schema: z.object({ mode: z.enum(["basic", "jql"]) }),
        })
    )
);
