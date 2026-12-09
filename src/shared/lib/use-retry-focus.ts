import { useEffect, useRef } from "react";

/**
 * Retry swaps the page to its loading state, unmounting the focused button:
 * when the request fails again, give focus back to Retry instead of <body>.
 * `kind` is the page's load view (`loading`, `error`, …); put `retryReference`
 * on the Retry button and call `markRetryPressed` in its click handler.
 */
export function useRetryFocus(kind: string) {
    const retryReference = useRef<HTMLButtonElement>(null);
    const retryPressed = useRef(false);
    useEffect(() => {
        if (kind === "loading") return;
        if (kind === "error" && retryPressed.current) {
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
