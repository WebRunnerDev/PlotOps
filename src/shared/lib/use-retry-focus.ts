// Rule: an action that swaps out the view holding the focused control gives
// focus somewhere when the view settles, never to <body>: back to the control
// if it returns, else to the page's heading. For Retry both outcomes hold: it
// fails again → Retry; it succeeds (or ends in another state, such as not
// found) → the page's `h1`, which takes `headingReference` and `tabIndex={-1}`.
// Focus is moved only when it was lost (on <body>): while the page reloads its
// other controls stay live, and focus the user put there stays. A state
// without that `h1` mounted still drops focus.
import { useEffect, useRef } from "react";

/**
 * What to do with focus when the load view becomes `kind`: `wait` while
 * loading (Retry stays pressed), `retry` when it failed again, `heading` when
 * it settled on anything else after Retry, `stay` when Retry was not pressed
 * or focus was not lost.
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

/**
 * The focus rule of `useRetryFocus`, pure so it is tested without a DOM.
 * `focusLost`: nothing holds focus (it is on <body>), so moving it takes it
 * from no one.
 */
export function resolveRetryFocusStep(
    kind: string,
    { focusLost, retryPressed }: { focusLost: boolean; retryPressed: boolean }
): RetryFocusStep {
    const is = (expected: RetryFocusKind) => kind === expected;
    if (is("loading")) return "wait";
    if (!retryPressed || !focusLost) return "stay";
    return is("error") ? "retry" : "heading";
}

/**
 * Retry swaps the page to its loading state, unmounting the focused button.
 * When the page settles with focus lost, focus goes back to Retry if the
 * request failed again, else to the page's heading, never to <body>; focus
 * the user put on another control meanwhile stays there. `kind` is the page's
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
        const focused = document.activeElement;
        const step = resolveRetryFocusStep(kind, {
            focusLost: focused === null || focused === document.body,
            retryPressed: retryPressed.current,
        });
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
