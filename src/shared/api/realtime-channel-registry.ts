import type { RealtimeChannel } from "@supabase/supabase-js";

import { supabase } from "@/shared/api/supabase";

/**
 * Ref-counted Realtime channels: mounts that join the same key (a Project, a
 * recipient) share one subscription. Returns `join`: the first join of a key
 * opens its channel, the last leave removes it. Later joins do not call their
 * own `openChannel`, so its handlers may not depend on who joined.
 *
 * `openChannel` subscribes with `catchUpAfterReconnect` and names a fresh
 * topic (`labels:${projectId}:${crypto.randomUUID()}`): `supabase.channel(name)`
 * reuses an existing channel, and `.on()` after `subscribe()` throws.
 */
export function createRealtimeChannelRegistry() {
    const entries = new Map<
        string,
        { channel: RealtimeChannel; subscribers: number }
    >();

    const leave = (key: string, onClosed?: () => void) => {
        const entry = entries.get(key);
        if (!entry) return;
        entry.subscribers -= 1;
        if (entry.subscribers > 0) return;
        entries.delete(key);
        void supabase.removeChannel(entry.channel);
        onClosed?.();
    };

    return function join(
        key: string,
        openChannel: () => RealtimeChannel,
        /** Runs after the last leave removed the channel. */
        onClosed?: () => void
    ): () => void {
        const existing = entries.get(key);
        if (existing) {
            existing.subscribers += 1;
        } else {
            entries.set(key, { channel: openChannel(), subscribers: 1 });
        }
        return () => leave(key, onClosed);
    };
}
