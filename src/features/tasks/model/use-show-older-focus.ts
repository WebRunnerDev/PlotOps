import { useEffect, useRef } from "react";

/**
 * Show more loads the last older page and unmounts itself: if it held focus,
 * focus would fall to <body> (rule in `@/shared/lib/use-retry-focus`). Once
 * the list renders the loaded page (`comments` changes), focus that was lost
 * (on <body> or a container around the Comments, as the drawer's dialog
 * catches it) goes to the Comments heading, which takes `headingReference`
 * and `tabIndex={-1}`. `loadOlder` arms it and runs the load; that page's
 * render clears it, and so does a failed load, which leaves the list.
 */
export function useShowOlderFocus(comments: readonly unknown[]) {
    const headingReference = useRef<HTMLHeadingElement>(null);
    const pressed = useRef(false);

    useEffect(() => {
        if (!pressed.current) return;
        pressed.current = false;
        const heading = headingReference.current;
        const holder = document.activeElement;
        if (heading && (!holder || holder.contains(heading))) heading.focus();
    }, [comments]);

    return {
        headingReference,
        /** Runs Show more's load; true when it failed. */
        loadOlder: async (load: () => Promise<{ isError: boolean }>) => {
            pressed.current = true;
            const { isError } = await load();
            if (isError) pressed.current = false;
            return isError;
        },
    };
}
