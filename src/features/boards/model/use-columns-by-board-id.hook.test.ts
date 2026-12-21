import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ProjectBoardColumn } from "@/features/boards/model/types";

import { useColumnsByBoardId } from "./use-columns-by-board-id";

const DEV_DONE: ProjectBoardColumn = {
    boardId: "dev",
    id: "dev-done",
    isDone: true,
    name: "Done",
};

const provider = vi.hoisted(() => ({
    fetchProjectColumns: vi.fn<() => Promise<ProjectBoardColumn[]>>(),
}));

vi.mock("@/features/boards/api/resolve-boards-provider", () => ({
    resolveBoardsProvider: () => provider,
}));
vi.mock("@/features/guest-mode", () => ({ isGuest: () => false }));

const BOARDS = [{ id: "dev" }];

function renderColumns() {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
    return renderHook(() => useColumnsByBoardId("project-1", BOARDS), {
        wrapper,
    });
}

// The callers tell "no columns" from "not loaded yet" by `load` (TASK-322).
describe("useColumnsByBoardId", () => {
    it("reports no data and no error while the columns load", () => {
        provider.fetchProjectColumns.mockReturnValue(new Promise(() => {}));

        const { result } = renderColumns();

        expect(result.current.load).toEqual({ hasData: false, isError: false });
        expect(result.current.isLoading).toBe(true);
    });

    it("reports the error when the columns request fails", async () => {
        provider.fetchProjectColumns.mockRejectedValue(new Error("down"));

        const { result } = renderColumns();

        await waitFor(() => {
            expect(result.current.load).toEqual({
                hasData: false,
                isError: true,
            });
        });
        expect(result.current.error?.message).toBe("down");
    });

    it("reports data and each Board's columns once they load", async () => {
        provider.fetchProjectColumns.mockResolvedValue([DEV_DONE]);

        const { result } = renderColumns();

        await waitFor(() => {
            expect(result.current.load).toEqual({
                hasData: true,
                isError: false,
            });
        });
        expect([...result.current.columnsByBoardId]).toEqual([
            ["dev", [{ id: "dev-done", isDone: true, name: "Done" }]],
        ]);
    });
});
