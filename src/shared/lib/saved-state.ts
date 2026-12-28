import type { z } from "zod";
import type { PersistOptions } from "zustand/middleware";

import { createJSONStorage } from "zustand/middleware";

import { safeGetItem, safeRemoveItem, safeSetItem } from "./safe-storage";

/** localStorage for `persist`: a blocked or full storage saves nothing. */
export const safeLocalStorage = createJSONStorage(() => ({
    getItem: (name) => safeGetItem("localStorage", name),
    removeItem: (name) => {
        safeRemoveItem("localStorage", name);
    },
    setItem: (name, value) => {
        safeSetItem("localStorage", name, value);
    },
}));

/**
 * `persist` options of a store kept in this browser. What was saved is used
 * only when it fits `schema`; anything else (another release's shape, an
 * edited value) leaves the store at its defaults.
 *
 * Version 0 is what stores wrote before they had a version, in the same
 * shape. A store whose saved shape changes raises its own `version` and
 * converts the older ones in its own `migrate`, set after this spread.
 */
export function savedStateOptions<
    State extends object,
    Saved extends Partial<State>,
>({
    name,
    partialize,
    schema,
}: {
    name: string;
    partialize: (state: State) => Saved;
    schema: z.ZodType<Saved>;
}) {
    return {
        merge: (saved, current) => {
            const { data, success } = schema.safeParse(saved);
            return success ? { ...current, ...data } : current;
        },
        // `merge` checks the shape, whatever version wrote it.
        migrate: (saved) => saved as Saved,
        name,
        partialize,
        storage: safeLocalStorage as PersistOptions<State, Saved>["storage"],
        version: 1,
    } satisfies PersistOptions<State, Saved>;
}
