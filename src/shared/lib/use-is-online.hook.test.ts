import { onlineManager } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useIsOnline } from "./use-is-online";

// Offline, TanStack pauses every query (`networkMode: "online"`): the page
// keeps its skeleton. The offline notice reads the same state (TASK-319).
afterEach(() => {
    onlineManager.setOnline(true);
});

describe("useIsOnline", () => {
    it("is false while TanStack Query is offline", () => {
        onlineManager.setOnline(false);

        const { result } = renderHook(() => useIsOnline());

        expect(result.current).toBe(false);
    });

    it("is true while TanStack Query is online", () => {
        onlineManager.setOnline(true);

        const { result } = renderHook(() => useIsOnline());

        expect(result.current).toBe(true);
    });

    it("follows the connection going and coming back", () => {
        onlineManager.setOnline(true);
        const { result } = renderHook(() => useIsOnline());

        act(() => {
            onlineManager.setOnline(false);
        });
        expect(result.current).toBe(false);

        act(() => {
            onlineManager.setOnline(true);
        });
        expect(result.current).toBe(true);
    });
});
