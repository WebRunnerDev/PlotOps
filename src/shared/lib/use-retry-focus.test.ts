import { describe, expect, expectTypeOf, it } from "vitest";

import {
    resolveRetryFocusStep,
    useRetryFocus,
} from "@/shared/lib/use-retry-focus";

// Where focus goes as the page's load view settles: a pure rule, so vitest
// (node, no DOM) checks it without rendering. The hook only applies it.
describe("resolveRetryFocusStep", () => {
    const lost = { focusLost: true, retryPressed: true };

    it("waits while the page reloads after Retry, keeping the press", () => {
        expect(resolveRetryFocusStep("loading", lost)).toBe("wait");
    });

    it("gives focus back to Retry when the request fails again", () => {
        expect(resolveRetryFocusStep("error", lost)).toBe("retry");
    });

    it.each(["ready", "notFound", "boardNotFound"])(
        "picks the heading step when Retry ends in %s",
        (kind) => {
            expect(resolveRetryFocusStep(kind, lost)).toBe("heading");
        }
    );

    // While the page reloads its other controls stay live (the Backlog's new
    // Draft form, toolbar, Board switcher): focus the user put there stays.
    it.each(["error", "ready", "notFound"])(
        "leaves focus alone on %s after Retry when focus was not lost",
        (kind) => {
            expect(
                resolveRetryFocusStep(kind, {
                    focusLost: false,
                    retryPressed: true,
                })
            ).toBe("stay");
        }
    );

    it.each(["error", "ready"])(
        "leaves focus alone on %s when Retry was not pressed",
        (kind) => {
            expect(
                resolveRetryFocusStep(kind, {
                    focusLost: true,
                    retryPressed: false,
                })
            ).toBe("stay");
        }
    );

    it("waits on loading when Retry was not pressed", () => {
        expect(
            resolveRetryFocusStep("loading", {
                focusLost: true,
                retryPressed: false,
            })
        ).toBe("wait");
    });
});

// Type-level spec, checked by `npm run typecheck` (tsconfig.app.test.json covers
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
