import type { RealtimeChannel } from "@supabase/supabase-js";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRealtimeChannelRegistry } from "./realtime-channel-registry";
import { supabase } from "./supabase";

function fakeChannel(topic: string) {
    return { topic } as unknown as RealtimeChannel;
}

beforeEach(() => {
    vi.spyOn(supabase, "removeChannel").mockResolvedValue("ok");
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("createRealtimeChannelRegistry", () => {
    it("opens one channel for two joins of the same key", () => {
        const join = createRealtimeChannelRegistry();
        const open = vi.fn(() => fakeChannel("a"));

        join("project-1", open);
        join("project-1", open);

        expect(open).toHaveBeenCalledTimes(1);
    });

    it("opens a channel per key", () => {
        const join = createRealtimeChannelRegistry();
        const open = vi.fn(() => fakeChannel("a"));

        join("project-1", open);
        join("project-2", open);

        expect(open).toHaveBeenCalledTimes(2);
    });

    it("keeps the channel while one join is left", () => {
        const join = createRealtimeChannelRegistry();
        const onClosed = vi.fn();
        const open = vi.fn(() => fakeChannel("a"));

        const leaveFirst = join("project-1", open, onClosed);
        join("project-1", open, onClosed);
        leaveFirst();

        expect(supabase.removeChannel).not.toHaveBeenCalled();
        expect(onClosed).not.toHaveBeenCalled();
    });

    it("removes the channel and reports it closed on the last leave", () => {
        const join = createRealtimeChannelRegistry();
        const channel = fakeChannel("a");
        const onClosed = vi.fn();

        const leaveFirst = join("project-1", () => channel, onClosed);
        const leaveSecond = join("project-1", () => channel, onClosed);
        leaveFirst();
        leaveSecond();

        expect(supabase.removeChannel).toHaveBeenCalledExactlyOnceWith(channel);
        expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it("opens a new channel for a join after the last leave", () => {
        const join = createRealtimeChannelRegistry();
        const open = vi.fn(() => fakeChannel("a"));

        join("project-1", open)();
        join("project-1", open);

        expect(open).toHaveBeenCalledTimes(2);
    });

    it("does not share a key between two registries", () => {
        const open = vi.fn(() => fakeChannel("a"));

        createRealtimeChannelRegistry()("project-1", open);
        createRealtimeChannelRegistry()("project-1", open);

        expect(open).toHaveBeenCalledTimes(2);
    });
});
