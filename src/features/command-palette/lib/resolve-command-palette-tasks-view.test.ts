import { describe, expect, it } from "vitest";

import { resolveCommandPaletteTasksView } from "@/features/command-palette/lib/resolve-command-palette-tasks-view";

const searching = {
    hasData: false,
    isError: false,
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
            resolveCommandPaletteTasksView({ ...searching, isError: true })
        ).toBe("error");
    });

    it("shows hits once Tasks are loaded", () => {
        expect(
            resolveCommandPaletteTasksView({ ...searching, hasData: true })
        ).toBe("hits");
    });

    it("keeps showing hits from loaded Tasks when a later refetch fails", () => {
        expect(
            resolveCommandPaletteTasksView({
                ...searching,
                hasData: true,
                isError: true,
            })
        ).toBe("hits");
    });
});
