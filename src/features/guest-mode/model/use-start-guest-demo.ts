import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { isChunkLoadError } from "@/shared/lib/chunk-load-error";
import { safeRemoveItem } from "@/shared/lib/safe-storage";

import {
    GUEST_DEMO_BOARD_ID,
    GUEST_DEMO_PROJECT_ID,
} from "../lib/guest-demo-ids";
import { startGuestSession } from "../lib/guest-session";

/**
 * How a demo start ended. "cancelled": the page went away, or the Guest
 * Session was left, while the seed loaded. "chunk-load-failed": the seed
 * could not be downloaded (a new deploy), which a reload fixes.
 */
type GuestDemoStart = "cancelled" | "chunk-load-failed" | "failed" | "started";

/**
 * «Try demo»: starts a Guest Session and opens the demo Board. The sign-in
 * form and the public About page both start the demo through it. Leaving the
 * page gives up a demo whose seed is still loading. `loading` stays on after
 * a start, until the Board replaces the page.
 */
export function useStartGuestDemo(): {
    loading: boolean;
    start: () => Promise<GuestDemoStart>;
} {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const startReference = useRef<AbortController | null>(null);

    useEffect(() => () => startReference.current?.abort(), []);

    const start = async (): Promise<GuestDemoStart> => {
        setLoading(true);
        const guestStart = new AbortController();
        startReference.current = guestStart;

        try {
            const identity = await startGuestSession(guestStart.signal);
            if (!identity) {
                setLoading(false);
                return "cancelled";
            }
        } catch (error) {
            setLoading(false);
            return isChunkLoadError(error) ? "chunk-load-failed" : "failed";
        }

        safeRemoveItem("sessionStorage", "plotops_pending_invite");
        try {
            await navigate({
                params: {
                    boardId: GUEST_DEMO_BOARD_ID,
                    projectId: GUEST_DEMO_PROJECT_ID,
                },
                to: "/projects/$projectId/boards/$boardId",
            });
        } catch {
            setLoading(false);
            return "failed";
        }
        return "started";
    };

    return { loading, start };
}
