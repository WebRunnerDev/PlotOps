import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useGrowExitClip } from "./line-loading-pulse";
import { useMountProgress } from "./use-mount-progress";

/**
 * `animate()` on a bare motion value ignores `<MotionConfig reducedMotion>`:
 * these hooks read the user's setting themselves (TASK-284).
 */
const motionSetting = vi.hoisted(() => ({ reduced: false }));

vi.mock("motion/react", async (importOriginal) => ({
    ...(await importOriginal<typeof import("motion/react")>()),
    useReducedMotion: () => motionSetting.reduced,
}));

const INNER_WIDTH = 100;
/** The clip spans the plot plus 10px on each side. */
const FULL_CLIP_WIDTH = 120;

beforeEach(() => {
    motionSetting.reduced = false;
});

describe("useMountProgress", () => {
    it("starts at 0 and animates when motion is allowed", () => {
        const { result } = renderHook(() => useMountProgress(undefined, 0, 0));

        expect(result.current.get()).toBe(0);
    });

    it("is at 1 from the first frame with reduced motion", () => {
        motionSetting.reduced = true;

        const { result } = renderHook(() => useMountProgress(undefined, 0, 0));

        expect(result.current.get()).toBe(1);
    });
});

describe("useGrowExitClip with reduced motion", () => {
    it.each(["enter", "exit"] as const)("hands %s off at once", (mode) => {
        motionSetting.reduced = true;
        const onComplete = vi.fn();

        renderHook(() => useGrowExitClip(INNER_WIDTH, mode, 0, onComplete));

        expect(onComplete).toHaveBeenCalledOnce();
    });

    it("holds the loading stroke drawn, with no cycle to complete", async () => {
        motionSetting.reduced = true;
        const onComplete = vi.fn();

        const { result } = renderHook(() =>
            useGrowExitClip(INNER_WIDTH, "loop", 0, onComplete)
        );

        // A derived value settles on the next frame.
        await vi.waitFor(() => {
            expect(result.current.clipWidth.get()).toBe(FULL_CLIP_WIDTH);
        });
        expect(onComplete).not.toHaveBeenCalled();
    });

    it("removes the drawn stroke on exit", async () => {
        motionSetting.reduced = true;

        const { rerender, result } = renderHook(
            ({ mode }: { mode: "exit" | "loop" }) =>
                useGrowExitClip(INNER_WIDTH, mode, 0),
            { initialProps: { mode: "loop" } }
        );
        await vi.waitFor(() => {
            expect(result.current.clipWidth.get()).toBe(FULL_CLIP_WIDTH);
        });

        rerender({ mode: "exit" });

        await vi.waitFor(() => {
            expect(result.current.clipWidth.get()).toBe(0);
        });
    });
});

describe("useGrowExitClip with motion allowed", () => {
    it("waits for the animation before handing enter off", () => {
        const onComplete = vi.fn();

        renderHook(() => useGrowExitClip(INNER_WIDTH, "enter", 0, onComplete));

        expect(onComplete).not.toHaveBeenCalled();
    });
});
