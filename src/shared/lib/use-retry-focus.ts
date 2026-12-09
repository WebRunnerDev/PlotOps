// Rule: an action that swaps out the view holding the focused control gives
// focus somewhere when the view settles, never to <body>: back to the control
// if it returns, else to the page's heading. Today the hook handles only the
// "fails again" case; a successful Retry still drops focus.
import { useEffect, useRef } from "react";

/** Lets through a union of literal kinds with `loading` and `error`, else `never`. */
type HasRetryFocusKinds<TKind extends string> = string extends TKind
    ? never
    : RetryFocusKind extends TKind
      ? unknown
      : never;

/** The load view kinds the hook reads; the page's view must have both. */
type RetryFocusKind = "error" | "loading";

/**
 * Retry swaps the page to its loading state, unmounting the focused button:
 * when the request fails again, give focus back to Retry instead of <body>.
 * `kind` is the page's load view kind: a union of literals with `loading` and
 * `error`, so a view without them, or a typo in them, does not compile. Put
 * `retryReference` on the Retry button and call `markRetryPressed` in its
 * click handler.
 */
export function useRetryFocus<TKind extends string>(
    kind: HasRetryFocusKinds<TKind> & TKind
) {
    const retryReference = useRef<HTMLButtonElement>(null);
    const retryPressed = useRef(false);
    useEffect(() => {
        const is = (expected: RetryFocusKind) => kind === expected;
        if (is("loading")) return;
        if (is("error") && retryPressed.current) {
            retryReference.current?.focus();
        }
        retryPressed.current = false;
    }, [kind]);
    return {
        markRetryPressed: () => {
            retryPressed.current = true;
        },
        retryReference,
    };
}
