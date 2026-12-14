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
const eq = vi.fn();

/** A PostgREST read: chainable filters, awaited for `{ count, data, error }`. */
function readQuery() {
    const result = Promise.resolve({
        count: rows.length,
        data: rows,
        error: null,
    });
    const query = Object.assign(result, {
        eq: (column: string, value: unknown) => {
            eq(column, value);
            return query;
        },
        order: () => query,
    });
    return query;
}

const from = vi.fn(() => ({ insert, select: () => readQuery() }));

vi.mock("@/shared/api/supabase", () => ({ supabase: { from } }));

const { fetchBoardColumns } = await import("./board-columns-api");

describe("fetchBoardColumns", () => {
    beforeEach(() => {
        rows = [];
        insert.mockClear();
        eq.mockClear();
        from.mockClear();
    });

    // Seeding default columns on read failed RLS for a Viewer and raced on the
    // primary key when two tabs opened the same empty Board.
    it("lets a Viewer open a Board that has no columns", async () => {
        await expect(fetchBoardColumns("board")).resolves.toEqual([]);
        expect(insert).not.toHaveBeenCalled();
    });

    it("returns the Board's columns", async () => {
        rows = [
            { id: "todo", is_done: false, name: "To Do" },
            { id: "done", is_done: true, name: "Done" },
        ];

        await expect(fetchBoardColumns("board")).resolves.toEqual([
            { id: "todo", isDone: false, name: "To Do" },
            { id: "done", isDone: true, name: "Done" },
        ]);
        expect(from).toHaveBeenCalledWith("board_columns");
        expect(eq).toHaveBeenCalledWith("board_id", "board");
    });
});

const { fetchProjectColumns } = await import("./board-columns-api");

describe("fetchProjectColumns", () => {
    beforeEach(() => {
        rows = [];
        eq.mockClear();
        from.mockClear();
    });

    it("reads the columns of every Board of a Project in one request by project_id", async () => {
        rows = [
            { board_id: "dev", id: "dev-todo", is_done: false, name: "To Do" },
            { board_id: "bugs", id: "bugs-done", is_done: true, name: "Fixed" },
        ];

        await expect(fetchProjectColumns("project")).resolves.toEqual([
            { boardId: "dev", id: "dev-todo", isDone: false, name: "To Do" },
            { boardId: "bugs", id: "bugs-done", isDone: true, name: "Fixed" },
        ]);
        expect(from).toHaveBeenCalledTimes(1);
        expect(from).toHaveBeenCalledWith("board_columns");
        expect(eq).toHaveBeenCalledTimes(1);
        expect(eq).toHaveBeenCalledWith("project_id", "project");
    });
});
