import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
    safeGetItem,
    safeRemoveItem,
    safeSetItem,
} from "@/shared/lib/safe-storage";

/** How the List query is edited: chips (Basic) or the query language (JQL). */
export type ListQueryMode = "basic" | "jql";

type ListQueryModeState = {
    mode: ListQueryMode;
    setMode: (mode: ListQueryMode) => void;
};

const safeLocalStorage = {
    getItem: (name: string) => safeGetItem("localStorage", name),
    removeItem: (name: string) => {
        safeRemoveItem("localStorage", name);
    },
    setItem: (name: string, value: string) => {
        safeSetItem("localStorage", name, value);
    },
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
        {
            name: "plotops:list-query-mode",
            partialize: (state) => ({ mode: state.mode }),
            storage: createJSONStorage(() => safeLocalStorage),
        }
    )
);
