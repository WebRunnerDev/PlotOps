import type { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";

export type RealtimeSubscribeStatus = `${REALTIME_SUBSCRIBE_STATES}`;

/**
 * Status callback for a Realtime `channel.subscribe(...)`. Pass one to every
 * channel: without it, events lost while the channel was down never arrive.
 *
 * Realtime does not replay the events it dropped while a channel was in
 * `CHANNEL_ERROR` or `TIMED_OUT`. When the channel is `SUBSCRIBED` again,
 * `onCatchUp` refetches what those events would have refreshed (invalidate
 * the queries the channel's events invalidate).
 */
export function catchUpAfterReconnect(
    onCatchUp: () => void
): (status: RealtimeSubscribeStatus) => void {
    let missedEvents = false;

    return (status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            missedEvents = true;
            return;
        }
        if (status === "SUBSCRIBED" && missedEvents) {
            missedEvents = false;
            onCatchUp();
        }
    };
}
