import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Supabase fake for `board_columns`: every read resolves to `rows` (and their
 * count); every write is refused the way RLS refuses a Viewer.
 */
const rlsError = {
    code: "42501",
    message:
        'new row violates row-level security policy for table "board_columns"',
};
let rows: Record<string, unknown>[] = [];
const insert = vi.fn(async () => ({ error: rlsError }));

/** A PostgREST read: chainable filters, awaited for `{ count, data, error }`. */
function readQuery() {
    const result = Promise.resolve({
        count: rows.length,
        data: rows,
        error: undefined,
    });
    const query = Object.assign(result, {
        eq: () => query,
        order: () => query,
    });
    return query;
}

vi.mock("@/shared/api/supabase", () => ({
    supabase: {
        from: () => ({ insert, select: () => readQuery() }),
    },
}));

const { fetchBoardColumns } = await import("./board-columns-api");

describe("fetchBoardColumns", () => {
    beforeEach(() => {
        rows = [];
        insert.mockClear();
    });

    // Seeding default columns on read failed RLS for a Viewer and raced on the
    // primary key when two tabs opened the same empty Board.
    it("lets a Viewer open a Board that has no columns", async () => {
        await expect(fetchBoardColumns("project", "board")).resolves.toEqual(
            []
        );
        expect(insert).not.toHaveBeenCalled();
    });

    it("returns the Board's columns", async () => {
        rows = [
            { id: "todo", is_done: false, name: "To Do" },
            { id: "done", is_done: true, name: "Done" },
        ];

        await expect(fetchBoardColumns("project", "board")).resolves.toEqual([
            { id: "todo", isDone: false, name: "To Do" },
            { id: "done", isDone: true, name: "Done" },
        ]);
    });
});
