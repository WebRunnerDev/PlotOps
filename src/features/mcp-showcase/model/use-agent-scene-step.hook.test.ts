import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { agentSceneStepMs } from "../lib/agent-scene-steps";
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
        const { result } = renderHook(() => useAgentSceneStep());

        expect(result.current).toBe("ask");
    });

    it("moves to the next step once the current one has been held", () => {
        const { result } = renderHook(() => useAgentSceneStep());

        act(() => {
            vi.advanceTimersByTime(agentSceneStepMs("ask"));
        });

        expect(result.current).toBe("create");
    });

    it("starts over at the ask after the reply", () => {
        const { result } = renderHook(() => useAgentSceneStep());

        for (const step of ["ask", "create", "move", "reply"] as const) {
            act(() => {
                vi.advanceTimersByTime(agentSceneStepMs(step));
            });
        }

        expect(result.current).toBe("ask");
    });

    it("shows the last step, still, with reduced motion", () => {
        motionSetting.reduced = true;

        const { result } = renderHook(() => useAgentSceneStep());
        act(() => {
            vi.advanceTimersByTime(60_000);
        });

        expect(result.current).toBe("reply");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("stops its timer on unmount", () => {
        const { unmount } = renderHook(() => useAgentSceneStep());

        unmount();

        expect(vi.getTimerCount()).toBe(0);
    });
});
