import { describe, expectTypeOf, it } from "vitest";

import { useRetryFocus } from "@/shared/lib/use-retry-focus";

// Type-level spec, checked by `npm run typecheck` (tsconfig.app.json covers
// src tests); the hooks are never called, `expectTypeOf` is a no-op at runtime.

type PageView = { kind: "error" } | { kind: "loading" } | { kind: "ready" };

describe("useRetryFocus kind", () => {
    it("takes a load view kind that has loading and error", () => {
        expectTypeOf((view: PageView) => {
            useRetryFocus(view.kind);
        }).toBeFunction();
    });

    it("rejects a view kind without loading or error, or with a typo in them", () => {
        expectTypeOf(
            (
                noLoading: "error" | "ready",
                noError: "loading" | "ready",
                typo: "eror" | "loading" | "ready",
                anyText: string
            ) => {
                // @ts-expect-error -- the view has no loading kind
                useRetryFocus(noLoading);
                // @ts-expect-error -- the view has no error kind
                useRetryFocus(noError);
                // @ts-expect-error -- "eror" is not the error kind
                useRetryFocus(typo);
                // @ts-expect-error -- any string is not a load view kind
                useRetryFocus(anyText);
            }
        ).toBeFunction();
    });
});
