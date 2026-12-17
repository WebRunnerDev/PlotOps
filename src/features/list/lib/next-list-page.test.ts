import { describe, expect, it } from "vitest";

import type { ListPage, ListTask } from "@/features/list/model/types";

import { listPageRows, nextListPageParameter } from "./next-list-page";

function page(
    rows: number,
    total: number,
    commentTaskIds?: string[]
): ListPage {
    const tasks = Array.from(
        { length: rows },
        (_, index) => ({ id: `t-${index}` }) as ListTask
    );
    return { commentTaskIds, tasks, total };
}

function row(id: string): ListTask {
    return { id } as ListTask;
}

describe("nextListPageParameter", () => {
    it("starts the next page after every row loaded so far", () => {
        const pages = [page(2, 5), page(2, 5)];
        expect(nextListPageParameter(pages[1]!, pages)?.offset).toBe(4);
    });

    it("gives every next page the Tasks the first page found through a Comment", () => {
        const pages = [page(2, 6, ["t-0", "t-9"]), page(2, 6)];
        expect(nextListPageParameter(pages[1]!, pages)).toEqual({
            commentTaskIds: ["t-0", "t-9"],
            offset: 4,
        });
    });

    it("passes an empty list on when the first page found no Task through a Comment", () => {
        const pages = [page(2, 5, [])];
        expect(nextListPageParameter(pages[0]!, pages)?.commentTaskIds).toEqual(
            []
        );
    });

    it("passes no list when the first page did not search Comments", () => {
        const pages = [page(2, 5)];
        expect(nextListPageParameter(pages[0]!, pages)).toEqual({ offset: 2 });
    });

    it.each([
        ["every match is loaded", [page(2, 4), page(2, 4)]],
        ["the last page came back empty", [page(2, 9), page(0, 9)]],
    ])("ends the List when %s", (_case, pages) => {
        expect(nextListPageParameter(pages.at(-1)!, pages)).toBeUndefined();
    });
});

describe("listPageRows", () => {
    it("shows a row a later page brings again once, where it first loaded", () => {
        const pages: ListPage[] = [
            { tasks: [row("t-1"), row("t-2")], total: 4 },
            { tasks: [row("t-2"), row("t-3")], total: 4 },
        ];
        expect(listPageRows(pages).map((task) => task.id)).toEqual([
            "t-1",
            "t-2",
            "t-3",
        ]);
    });
});
