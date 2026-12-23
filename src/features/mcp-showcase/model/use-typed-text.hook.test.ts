import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TYPING_MS_PER_CHAR, type TypingPhase } from "../lib/typed-text";
import { useTypedText } from "./use-typed-text";

const motionSetting = vi.hoisted(() => ({ reduced: false }));

vi.mock("motion/react", async (importOriginal) => ({
    ...(await importOriginal<typeof import("motion/react")>()),
    useReducedMotion: () => motionSetting.reduced,
}));

const TEXT = "File a bug";

/** Each tick schedules the next after a render, so time goes tick by tick. */
function tick(times: number) {
    for (let index = 0; index < times; index++) {
        act(() => {
            vi.advanceTimersByTime(TYPING_MS_PER_CHAR);
        });
    }
}

beforeEach(() => {
    motionSetting.reduced = false;
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("useTypedText", () => {
    it("types one character per tick", () => {
        const { result } = renderHook(() => useTypedText(TEXT, "typing"));
        tick(4);

        expect(result.current).toBe("File");
    });

    it("runs no timer once the whole text is typed", () => {
        const { result } = renderHook(() => useTypedText(TEXT, "typing"));
        tick(TEXT.length);

        expect(result.current).toBe(TEXT);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts from the first character on a new typing phase", () => {
        const { rerender, result } = renderHook(
            ({ phase }: { phase: TypingPhase }) => useTypedText(TEXT, phase),
            { initialProps: { phase: "typing" } }
        );
        tick(4);
        rerender({ phase: "done" });

        rerender({ phase: "typing" });

        expect(result.current).toBe("");
    });

    it("shows the whole text and runs no timer with reduced motion", () => {
        motionSetting.reduced = true;

        const { result } = renderHook(() => useTypedText(TEXT, "typing"));

        expect(result.current).toBe(TEXT);
        expect(vi.getTimerCount()).toBe(0);
    });
});
