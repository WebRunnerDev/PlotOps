import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AGENT_SCENE_STEPS, agentSceneStepMs } from "../lib/agent-scene-steps";
import { useAgentSceneStep } from "./use-agent-scene-step";

const motionSetting = vi.hoisted(() => ({ reduced: false }));

vi.mock("motion/react", async (importOriginal) => ({
    ...(await importOriginal<typeof import("motion/react")>()),
    useReducedMotion: () => motionSetting.reduced,
}));

beforeEach(() => {
    motionSetting.reduced = false;
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("useAgentSceneStep", () => {
    it("starts at the ask when motion is allowed", () => {
        const { result } = renderHook(() => useAgentSceneStep(true));

        expect(result.current).toBe("ask");
    });

    it("moves to the next step once the current one has been held", () => {
        const { result } = renderHook(() => useAgentSceneStep(true));

        act(() => {
            vi.advanceTimersByTime(agentSceneStepMs("ask"));
        });

        expect(result.current).toBe("createCall");
    });

    it("starts over at the ask after the reply", () => {
        const { result } = renderHook(() => useAgentSceneStep(true));

        for (const step of AGENT_SCENE_STEPS) {
            act(() => {
                vi.advanceTimersByTime(agentSceneStepMs(step));
            });
        }

        expect(result.current).toBe("ask");
    });

    it("holds the ask and runs no timer while paused", () => {
        const { result } = renderHook(() => useAgentSceneStep(false));
        act(() => {
            vi.advanceTimersByTime(60_000);
        });

        expect(result.current).toBe("ask");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts over at the ask when paused mid-loop", () => {
        const { rerender, result } = renderHook(
            ({ playing }) => useAgentSceneStep(playing),
            { initialProps: { playing: true } }
        );
        act(() => {
            vi.advanceTimersByTime(agentSceneStepMs("ask"));
        });

        rerender({ playing: false });

        expect(result.current).toBe("ask");
    });

    it("shows the last step, still, with reduced motion", () => {
        motionSetting.reduced = true;

        const { result } = renderHook(() => useAgentSceneStep(true));
        act(() => {
            vi.advanceTimersByTime(60_000);
        });

        expect(result.current).toBe("reply");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("stops its timer on unmount", () => {
        const { unmount } = renderHook(() => useAgentSceneStep(true));

        unmount();

        expect(vi.getTimerCount()).toBe(0);
    });
});
