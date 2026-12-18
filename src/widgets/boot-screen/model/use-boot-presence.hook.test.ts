import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BOOT_EXIT_MS, useBootPresence } from "./use-boot-presence";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("boot cover presence", () => {
    it("is mounted and not exiting while shown", () => {
        const { result } = renderHook(() => useBootPresence(true));

        expect(result.current).toEqual({ exiting: false, mounted: true });
    });

    it("is not mounted when never shown", () => {
        const { result } = renderHook(() => useBootPresence(false));

        expect(result.current.mounted).toBe(false);
    });

    it("stays mounted and exiting until the exit has played", () => {
        const { rerender, result } = renderHook(
            ({ show }) => useBootPresence(show),
            { initialProps: { show: true } }
        );

        rerender({ show: false });
        expect(result.current).toEqual({ exiting: true, mounted: true });

        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS - 1);
        });
        expect(result.current.mounted).toBe(true);

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(result.current).toEqual({ exiting: false, mounted: false });
    });

    it("stays mounted when shown again during the exit", () => {
        const { rerender, result } = renderHook(
            ({ show }) => useBootPresence(show),
            { initialProps: { show: true } }
        );

        rerender({ show: false });
        rerender({ show: true });
        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS);
        });

        expect(result.current).toEqual({ exiting: false, mounted: true });
    });

    it("mounts again when shown after the exit", () => {
        const { rerender, result } = renderHook(
            ({ show }) => useBootPresence(show),
            { initialProps: { show: true } }
        );

        rerender({ show: false });
        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS);
        });
        rerender({ show: true });

        expect(result.current).toEqual({ exiting: false, mounted: true });
    });
});
