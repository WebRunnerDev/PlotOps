import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BOOT_EXIT_MS, useBootPresence } from "./use-boot-presence";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

function renderPresence(show: boolean, key = "boot") {
    return renderHook(
        ({ coverKey, shown }) => useBootPresence(shown, coverKey),
        { initialProps: { coverKey: key, shown: show } }
    );
}

describe("boot cover presence", () => {
    it("renders the cover while shown", () => {
        const { result } = renderPresence(true);

        expect(result.current).toEqual([{ exiting: false, key: "boot" }]);
    });

    it("renders nothing when never shown", () => {
        const { result } = renderPresence(false);

        expect(result.current).toEqual([]);
    });

    it("keeps an exiting cover until its exit has played", () => {
        const { rerender, result } = renderPresence(true);

        rerender({ coverKey: "boot", shown: false });
        expect(result.current).toEqual([{ exiting: true, key: "boot" }]);
        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS - 1);
        });
        expect(result.current).toHaveLength(1);

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(result.current).toEqual([]);
    });

    it("crossfades to a new key: the old cover exits while the new one stays", () => {
        const { rerender, result } = renderPresence(true);

        rerender({ coverKey: "boot-error", shown: true });
        expect(result.current).toEqual([
            { exiting: true, key: "boot" },
            { exiting: false, key: "boot-error" },
        ]);
        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS);
        });
        expect(result.current).toEqual([{ exiting: false, key: "boot-error" }]);
    });

    it("keeps a cover shown again during its exit", () => {
        const { rerender, result } = renderPresence(true);

        rerender({ coverKey: "boot", shown: false });
        rerender({ coverKey: "boot", shown: true });
        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS);
        });

        expect(result.current).toEqual([{ exiting: false, key: "boot" }]);
    });

    it("renders the cover again when shown after its exit", () => {
        const { rerender, result } = renderPresence(true);

        rerender({ coverKey: "boot", shown: false });
        act(() => {
            vi.advanceTimersByTime(BOOT_EXIT_MS);
        });
        rerender({ coverKey: "boot", shown: true });

        expect(result.current).toEqual([{ exiting: false, key: "boot" }]);
    });
});
