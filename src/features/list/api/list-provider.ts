import type { ListQuery } from "@/features/list/lib/list-query";
import type { ListPage } from "@/features/list/model/types";

/** One page of the List: the query, where the page starts, and its size. */
export type ListPageRequest = {
    /**
     * A next page of a search in Comments: the first page's
     * {@link ListPage.commentTaskIds}, so the page searches no Comment again.
     */
    commentTaskIds?: readonly string[];
    limit: number;
    offset: number;
    projectId: string;
    query: ListQuery;
    /** The viewer's day (`YYYY-MM-DD`) that "overdue" counts from. */
    today: string;
};

/** Reads List pages from Supabase (`list_query_tasks`) or the Guest sandbox. */
export type ListProvider = {
    fetchListPage(request: ListPageRequest): Promise<ListPage>;
};
