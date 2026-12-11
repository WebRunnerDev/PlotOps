/**
 * Saved filter (CONTEXT.md): a named List query of one Project, personal or
 * shared with the Team. The List URL carries its id (`?filter=`): a link with
 * only the id shows the filter as last saved. Once the person changes the
 * query, the URL holds the whole changed query next to the id, and the filter
 * reads as modified until it is saved or the query is changed back.
 *
 * Who may do what mirrors `20261213120000_saved_filters.sql`; the database
 * decides, this only shapes the UI.
 */
import type { ProjectAccessRole } from "@/features/teams";

import {
    encodeListConditions,
    type ListQuery,
    type ListSearch,
    parseListSearch,
    toListSearch,
} from "./list-query";

/** The List page's URL: the query, and the open Saved filter's id. */
export type ListPageSearch = ListSearch & {
    filter?: string;
};

export type SavedFilter = {
    /** Absent once the author's account is gone. */
    authorId?: string;
    id: string;
    name: string;
    projectId: string;
    /** The query as {@link toStoredListSearch} wrote it. */
    search: ListSearch;
    updatedAt: string;
    visibility: SavedFilterVisibility;
};

export type SavedFilterPermissions = {
    /** Turn it personal / team (the author only; team also needs `canShare`). */
    canChangeVisibility: boolean;
    /** Rename, save a changed query over it, delete it. */
    canEdit: boolean;
    /** Save a filter for the whole Team (Contributor+). */
    canShare: boolean;
};

export type SavedFilterViewer = {
    role: null | ProjectAccessRole;
    userId: string | undefined;
};

export type SavedFilterVisibility = "personal" | "team";

/** A Project holds at most this many team Saved filters, and each person as many personal ones. */
export const SAVED_FILTERS_CAP = 50;

/** Longest Saved filter name, as the table's check allows. */
export const SAVED_FILTER_NAME_MAX = 80;

const QUERY_KEYS = ["c", "cols", "comments", "sort", "text"] as const;

const CONTRIBUTOR_PLUS = new Set<ProjectAccessRole>([
    "admin",
    "contributor",
    "manager",
    "owner",
]);
const MANAGER_PLUS = new Set<ProjectAccessRole>(["admin", "manager", "owner"]);

/**
 * The query the List shows and whether it differs from the open Saved
 * filter's. Without a filter it is the URL's query, as before Saved filters.
 */
export function resolveListView(
    search: ListPageSearch,
    filter?: SavedFilter
): { modified: boolean; query: ListQuery } {
    if (!filter) return { modified: false, query: parseListSearch(search) };
    const saved = parseListSearch(filter.search);
    if (!hasOwnQuery(search)) return { modified: false, query: saved };
    const query = parseListSearch(search);
    return { modified: !sameListQuery(query, saved), query };
}

/** Two queries ask for the same List: conditions, text, flag, sort, columns. */
export function sameListQuery(left: ListQuery, right: ListQuery): boolean {
    const a = toStoredListSearch(left);
    const b = toStoredListSearch(right);
    return QUERY_KEYS.every((key) => a[key] === b[key]);
}

/** Why a Saved filter write was refused, for the message the person sees. */
export function savedFilterErrorKind(
    error: unknown
): "cap" | "forbidden" | "nameTaken" | "other" {
    if (!error || typeof error !== "object") return "other";
    const { code, hint } = error as { code?: unknown; hint?: unknown };
    if (code === "23505") return "nameTaken";
    if (code === "P0001" && hint === "saved_filters_cap") return "cap";
    if (code === "42501") return "forbidden";
    return "other";
}

/** What the viewer may do with a Saved filter (`undefined`: a new one). */
export function savedFilterPermissions(
    filter: SavedFilter | undefined,
    viewer: SavedFilterViewer
): SavedFilterPermissions {
    const canShare = viewer.role !== null && CONTRIBUTOR_PLUS.has(viewer.role);
    if (!filter) {
        return { canChangeVisibility: true, canEdit: true, canShare };
    }
    const isAuthor =
        viewer.userId !== undefined && filter.authorId === viewer.userId;
    const isManager = viewer.role !== null && MANAGER_PLUS.has(viewer.role);
    return {
        canChangeVisibility: isAuthor,
        canEdit: isAuthor || (filter.visibility === "team" && isManager),
        canShare,
    };
}

/** By name, numbers in names by value («Sprint 2» before «Sprint 10»). */
export function sortSavedFilters(filters: SavedFilter[]): SavedFilter[] {
    return filters.toSorted(
        (left, right) =>
            left.name.localeCompare(right.name, undefined, {
                numeric: true,
            }) || left.id.localeCompare(right.id)
    );
}

/**
 * The URL for a query: as the List always wrote it without a Saved filter;
 * with one, its id alone while the query is the saved one, else the id and
 * the whole query.
 */
export function toListPageSearch(
    query: ListQuery,
    filter?: SavedFilter
): ListPageSearch {
    if (!filter) return toListSearch(query);
    if (sameListQuery(query, parseListSearch(filter.search))) {
        return { filter: filter.id };
    }
    return { ...toStoredListSearch(query), filter: filter.id };
}

/**
 * A query as a Saved filter stores it: as the URL writes it, but with the
 * conditions, sort and columns written out even when they equal the List's
 * default, so a later change of that default leaves saved filters as they are.
 */
export function toStoredListSearch(query: ListQuery): ListSearch {
    return {
        ...toListSearch(query),
        c: encodeListConditions(query.conditions),
        cols: query.columns.join(","),
        sort: `${query.sort.field}.${query.sort.direction}`,
    };
}

function hasOwnQuery(search: ListPageSearch): boolean {
    return QUERY_KEYS.some((key) => search[key] !== undefined);
}
