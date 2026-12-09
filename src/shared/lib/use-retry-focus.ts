// Rule: an action that swaps out the view holding the focused control gives
// focus somewhere when the view settles, never to <body>: back to the control
// if it returns, else to the page's heading. For Retry both outcomes hold: it
// fails again → Retry; it succeeds (or ends in another state, such as not
// found) → the page's `h1`, which takes `headingReference` and `tabIndex={-1}`.
// A state without that `h1` mounted still drops focus.
import { useEffect, useRef } from "react";

/**
 * What to do with focus when the load view becomes `kind`: `wait` while
 * loading (Retry stays pressed), `retry` when it failed again, `heading` when
 * it settled on anything else after Retry, `stay` when Retry was not pressed.
 */
export type RetryFocusStep = "heading" | "retry" | "stay" | "wait";

/** Lets through a union of literal kinds with `loading` and `error`, else `never`. */
type HasRetryFocusKinds<TKind extends string> = string extends TKind
    ? never
    : RetryFocusKind extends TKind
      ? unknown
      : never;

/** The load view kinds the hook reads; the page's view must have both. */
type RetryFocusKind = "error" | "loading";

/** The focus rule of `useRetryFocus`, pure so it is tested without a DOM. */
export function resolveRetryFocusStep(
    kind: string,
    retryPressed: boolean
): RetryFocusStep {
    if (kind === "loading") return "wait";
    if (!retryPressed) return "stay";
    return kind === "error" ? "retry" : "heading";
}

/**
 * Retry swaps the page to its loading state, unmounting the focused button.
 * When the page settles, focus goes back to Retry if the request failed
 * again, else to the page's heading, never to <body>. `kind` is the page's
 * load view kind: a union of literals with `loading` and `error`, so a view
 * without them, or a typo in them, does not compile. Put `retryReference` on
 * the Retry button, call `markRetryPressed` in its click handler, and put
 * `headingReference` on the page's `h1` with `tabIndex={-1}`.
 */
export function useRetryFocus<TKind extends string>(
    kind: HasRetryFocusKinds<TKind> & TKind
) {
    const headingReference = useRef<HTMLHeadingElement>(null);
    const retryReference = useRef<HTMLButtonElement>(null);
    const retryPressed = useRef(false);
    useEffect(() => {
        const step = resolveRetryFocusStep(kind, retryPressed.current);
        if (step === "wait") return;
        if (step === "retry") retryReference.current?.focus();
        if (step === "heading") headingReference.current?.focus();
        retryPressed.current = false;
    }, [kind]);
    return {
        headingReference,
        markRetryPressed: () => {
            retryPressed.current = true;
        },
        retryReference,
    };
}
