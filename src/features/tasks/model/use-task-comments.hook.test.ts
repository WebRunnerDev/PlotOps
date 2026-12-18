import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TaskComment } from "@/entities/task";

const guestComments = vi.hoisted(() => ({ list: [] as TaskComment[] }));

vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => true,
}));

vi.mock("@/features/tasks/api/guest-task-comments", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    fetchGuestTaskComments: () => guestComments.list,
}));

const { useTaskComments } = await import("./use-task-comments");

function comment(index: number, parentId: null | string = null): TaskComment {
    return {
        body: `c${index}`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
        id: `c${String(index).padStart(2, "0")}`,
        parentId,
        taskId: "task-1",
        updatedAt: "",
    };
}

function renderComments() {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
    return renderHook(() => useTaskComments("task-1"), { wrapper });
}

beforeEach(() => {
    // 25 threads, one a minute; the oldest has a reply.
    guestComments.list = [
        ...Array.from({ length: 25 }, (_, index) => comment(index)),
        comment(30, "c00"),
    ];
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("useTaskComments", () => {
    it("loads the newest 20 threads first", async () => {
        const { result } = renderComments();

        await waitFor(() => {
            expect(result.current.comments).toHaveLength(20);
        });
        expect(result.current.comments[0]?.id).toBe("c05");
        expect(result.current.hasOlder).toBe(true);
    });

    it("the total counts every Comment while only the newest page is loaded", async () => {
        const { result } = renderComments();

        await waitFor(() => {
            expect(result.current.comments).toHaveLength(20);
        });
        expect(result.current.hasOlder).toBe(true);
        expect(result.current.total).toBe(26);
    });

    it("loading older threads adds them with their replies, oldest first", async () => {
        const { result } = renderComments();
        await waitFor(() => {
            expect(result.current.hasOlder).toBe(true);
        });

        await act(async () => {
            await result.current.loadOlder();
        });

        await waitFor(() => {
            expect(result.current.comments).toHaveLength(26);
        });
        expect(result.current.comments[0]?.id).toBe("c00");
        expect(result.current.comments.some((c) => c.id === "c30")).toBe(true);
        expect(result.current.hasOlder).toBe(false);
    });

    it("finding a Comment loads older pages until it is there", async () => {
        const { result } = renderComments();
        await waitFor(() => {
            expect(result.current.comments).toHaveLength(20);
        });

        await act(async () => {
            await result.current.findComment("c30");
        });

        await waitFor(() => {
            expect(result.current.comments.some((c) => c.id === "c30")).toBe(
                true
            );
        });
    });
});
