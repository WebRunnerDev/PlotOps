import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { resolveCommandPaletteTasksView } from "@/features/command-palette/lib/resolve-command-palette-tasks-view";
import { toQueryLoad } from "@/shared/lib/query-load-view";

const TASKS = [{ id: "task-1" }];

const searching = {
    load: toQueryLoad({ data: undefined, isError: false }),
    searching: true,
    showTasks: true,
};

describe("resolveCommandPaletteTasksView", () => {
    it.each([
        ["no Project to search Tasks in", { showTasks: false }],
        ["nothing typed yet", { searching: false }],
    ])("shows no Tasks state with %s", (_case, patch) => {
        expect(resolveCommandPaletteTasksView({ ...searching, ...patch })).toBe(
            "none"
        );
    });

    it("shows loading while the first Tasks request is in flight", () => {
        expect(resolveCommandPaletteTasksView(searching)).toBe("loading");
    });

    it("shows the error when the Tasks request failed with nothing loaded", () => {
        expect(
            resolveCommandPaletteTasksView({
                ...searching,
                load: toQueryLoad({ data: undefined, isError: true }),
            })
        ).toBe("error");
    });

    it("shows hits once Tasks are loaded", () => {
        expect(
            resolveCommandPaletteTasksView({
                ...searching,
                load: toQueryLoad({ data: TASKS, isError: false }),
            })
        ).toBe("hits");
    });

    it("keeps showing hits from loaded Tasks when a later refetch fails", () => {
        expect(
            resolveCommandPaletteTasksView({
                ...searching,
                load: toQueryLoad({ data: TASKS, isError: true }),
            })
        ).toBe("hits");
    });

    // Retry refetches a query that failed with no data: TanStack puts it back
    // to pending while it runs, so the error gives way to loading.
    it("shows loading while Retry refetches after a failure", async () => {
        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        let fail = true;
        const observer = new QueryObserver(queryClient, {
            queryFn: () =>
                fail
                    ? Promise.reject(new Error("offline"))
                    : new Promise<typeof TASKS>(() => {}),
            queryKey: ["tasks", "project", "project-1"],
        });
        const unsubscribe = observer.subscribe(() => {});
        await expect.poll(() => observer.getCurrentResult().isError).toBe(true);
        const view = () =>
            resolveCommandPaletteTasksView({
                ...searching,
                load: toQueryLoad(observer.getCurrentResult()),
            });
        expect(view()).toBe("error");

        fail = false;
        void observer.refetch();

        expect(view()).toBe("loading");
        unsubscribe();
    });
});
