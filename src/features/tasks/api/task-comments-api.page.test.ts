import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A `task_comments` table behind a PostgREST-like fake: the filters, order
 * and limit `fetchTaskCommentsPage` sends are applied to `rows` in memory,
 * so the test reads which Comments a page holds, not how it was asked.
 */
type Row = {
    author: null;
    author_id: null;
    body: string;
    created_at: string;
    id: string;
    parent_id: null | string;
    project_id: string;
    task_id: string;
    updated_at: string;
};

let rows: Row[] = [];

const CURSOR_FILTER =
    /^created_at\.lt\."([^"]+)",and\(created_at\.eq\."([^"]+)",id\.lt\.([^)]+)\)$/;

function tableQuery(options?: { count?: string; head?: boolean }) {
    let result = [...rows];
    let orders: { ascending: boolean; column: keyof Row }[] = [];
    let limit: number | undefined;
    /** Answers once the call's chain (all synchronous) has set every filter. */
    const answer = new Promise((resolve) => {
        queueMicrotask(() => {
            const sorted = result.toSorted((a, b) => {
                for (const { ascending, column } of orders) {
                    const order = String(a[column]).localeCompare(
                        String(b[column])
                    );
                    if (order !== 0) return ascending ? order : -order;
                }
                return 0;
            });
            const data = sorted.slice(0, limit ?? sorted.length);
            resolve({
                count: options?.count ? result.length : null,
                data: options?.head ? null : data,
                error: null,
            });
        });
    });
    const query = Object.assign(answer, {
        eq: (column: keyof Row, value: unknown) => {
            result = result.filter((row) => row[column] === value);
            return query;
        },
        in: (column: keyof Row, values: unknown[]) => {
            result = result.filter((row) => values.includes(row[column]));
            return query;
        },
        is: (column: keyof Row, value: null) => {
            result = result.filter((row) => row[column] === value);
            return query;
        },
        limit: (count: number) => {
            limit = count;
            return query;
        },
        or: (filter: string) => {
            const match = CURSOR_FILTER.exec(filter);
            if (!match) throw new Error(`unexpected filter ${filter}`);
            const [, before, at, id] = match;
            result = result.filter(
                (row) =>
                    row.created_at < before! ||
                    (row.created_at === at && row.id < id!)
            );
            return query;
        },
        order: (column: keyof Row, { ascending }: { ascending: boolean }) => {
            orders = [...orders, { ascending, column }];
            return query;
        },
    });
    return query;
}

vi.mock("@/shared/api/supabase", () => ({
    supabase: {
        from: () => ({
            select: (_columns: string, options?: { head?: boolean }) =>
                tableQuery(options),
        }),
    },
}));

const { fetchTaskCommentsPage } = await import("./task-comments-api");

function row(id: string, minute: number, parentId: null | string = null): Row {
    const time = `2026-12-01T10:${String(minute).padStart(2, "0")}:00.123456+00:00`;
    return {
        author: null,
        author_id: null,
        body: id,
        created_at: time,
        id,
        parent_id: parentId,
        project_id: "p",
        task_id: "task-1",
        updated_at: time,
    };
}

const ids = (page: { comments: { id: string }[] }) =>
    page.comments.map((comment) => comment.id);

beforeEach(() => {
    // Roots r1..r5 a minute apart; r2 has a reply; another Task's Comment.
    rows = [
        row("r1", 1),
        row("r2", 2),
        row("r3", 3),
        row("r4", 4),
        row("r5", 5),
        row("r2-reply", 9, "r2"),
        { ...row("other", 6), task_id: "task-2" },
    ];
});

describe("fetchTaskCommentsPage", () => {
    it("the first page holds the newest roots, oldest first, and a cursor to older ones", async () => {
        const page = await fetchTaskCommentsPage("task-1", undefined, 2);

        expect(ids(page)).toEqual(["r4", "r5"]);
        expect(page.next).toEqual({
            createdAt: "2026-12-01T10:04:00.123456+00:00",
            id: "r4",
        });
    });

    it("the first page counts every Comment of the Task, replies included", async () => {
        const page = await fetchTaskCommentsPage("task-1", undefined, 2);

        expect(page.total).toBe(6);
    });

    it("an older page starts below the cursor and carries its roots' replies", async () => {
        const first = await fetchTaskCommentsPage("task-1", undefined, 2);

        const second = await fetchTaskCommentsPage("task-1", first.next, 2);

        expect(ids(second)).toEqual(["r2", "r3", "r2-reply"]);
    });

    it("the oldest page has no cursor", async () => {
        const first = await fetchTaskCommentsPage("task-1", undefined, 3);

        const second = await fetchTaskCommentsPage("task-1", first.next, 3);

        expect(second.next).toBeUndefined();
    });

    it("roots at the same time page by id, none skipped or repeated", async () => {
        rows = [{ ...row("a", 1) }, { ...row("b", 1) }, { ...row("c", 1) }];

        const first = await fetchTaskCommentsPage("task-1", undefined, 2);
        const second = await fetchTaskCommentsPage("task-1", first.next, 2);

        expect([...ids(second), ...ids(first)]).toEqual(["a", "b", "c"]);
    });
});
