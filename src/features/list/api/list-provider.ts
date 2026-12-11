import type { ListQuery } from "@/features/list/lib/list-query";
import type { ListPage } from "@/features/list/model/types";

/** One page of the List: the query, where the page starts, and its size. */
export type ListPageRequest = {
    limit: number;
    now: Date;
    offset: number;
    projectId: string;
    query: ListQuery;
};

/** Reads List pages from Supabase (`list_query_tasks`) or the Guest sandbox. */
export type ListProvider = {
    fetchListPage(request: ListPageRequest): Promise<ListPage>;
};
