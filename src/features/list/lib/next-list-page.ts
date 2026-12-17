import type { ListPage, ListTask } from "@/features/list/model/types";

/** Where a List page starts, and the Comment search it reuses. */
type ListPageParameter = {
    /** The first page's {@link ListPage.commentTaskIds}; absent on the first page. */
    commentTaskIds?: string[];
    offset: number;
};

/** The first page searches the Comments itself. */
export const FIRST_LIST_PAGE: ListPageParameter = { offset: 0 };

/**
 * The rows of every page loaded, each Task once. Pages are fetched by offset,
 * so a row that moved further down the sort since an earlier page loaded
 * (a cell edit leaves the List unrefetched) comes back on a later page.
 */
export function listPageRows(pages: readonly ListPage[]): ListTask[] {
    const seen = new Set<string>();
    return pages.flatMap((page) =>
        page.tasks.filter((task) => {
            if (seen.has(task.id)) return false;
            seen.add(task.id);
            return true;
        })
    );
}

/**
 * The page after `pages`, or `undefined` when the List ends: the total, not a
 * short page, says when. Every next page carries the Tasks the first page
 * found through a Comment, so it searches no Comment again (TASK-337). A
 * refetch refetches the first page first, so the next ones get its fresh list.
 */
export function nextListPageParameter(
    lastPage: ListPage,
    pages: readonly ListPage[]
): ListPageParameter | undefined {
    const loaded = pages.reduce((total, page) => total + page.tasks.length, 0);
    if (lastPage.tasks.length === 0 || loaded >= lastPage.total) {
        return undefined;
    }
    const commentTaskIds = pages[0]?.commentTaskIds;
    return commentTaskIds
        ? { commentTaskIds, offset: loaded }
        : { offset: loaded };
}
