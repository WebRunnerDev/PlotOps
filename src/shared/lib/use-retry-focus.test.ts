import { describe, expect, expectTypeOf, it } from "vitest";

import {
    resolveRetryFocusStep,
    useRetryFocus,
} from "@/shared/lib/use-retry-focus";

// Where focus goes as the page's load view settles: a pure rule, so vitest
// (node, no DOM) checks it without rendering. The hook only applies it.
describe("resolveRetryFocusStep", () => {
    it("waits while the page reloads after Retry, keeping the press", () => {
        expect(resolveRetryFocusStep("loading", true)).toBe("wait");
    });

    it("gives focus back to Retry when the request fails again", () => {
        expect(resolveRetryFocusStep("error", true)).toBe("retry");
    });

    it.each(["ready", "notFound", "boardNotFound"])(
        "moves focus to the page's heading when Retry ends in %s",
        (kind) => {
            expect(resolveRetryFocusStep(kind, true)).toBe("heading");
        }
    );

    it.each(["error", "ready"])(
        "leaves focus alone on %s when Retry was not pressed",
        (kind) => {
            expect(resolveRetryFocusStep(kind, false)).toBe("stay");
        }
    );

    it("waits on loading when Retry was not pressed", () => {
        expect(resolveRetryFocusStep("loading", false)).toBe("wait");
    });
});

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
