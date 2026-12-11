import type { SavedFiltersProvider } from "@/features/list/api/saved-filters-provider";
import type { ListSearch } from "@/features/list/lib/list-query";
import type { Database } from "@/shared/api/database.types";

import { type SavedFilter } from "@/features/list/lib/saved-filter";
import { supabase } from "@/shared/api/supabase";

type SavedFilterRow = Database["public"]["Tables"]["saved_filters"]["Row"];

const COLUMNS =
    "id, project_id, author_id, name, visibility, query, updated_at";
const QUERY_KEYS = ["c", "cols", "comments", "sort", "text"] as const;

/**
 * Real accounts: `saved_filters` under RLS. An update or delete that RLS
 * filters out touches no row and returns no error, so each one reads its rows
 * back and refuses when there are none.
 */
export const supabaseSavedFiltersProvider: SavedFiltersProvider = {
    async createSavedFilter(projectId, input) {
        const { data, error } = await supabase
            .from("saved_filters")
            .insert({
                name: input.name,
                project_id: projectId,
                query: input.search,
                visibility: input.visibility,
            })
            .select(COLUMNS)
            .single();
        if (error) throw error;
        return mapSavedFilter(data);
    },

    async deleteSavedFilter(filterId) {
        const { data, error } = await supabase
            .from("saved_filters")
            .delete()
            .eq("id", filterId)
            .select("id");
        if (error) throw error;
        if (data.length === 0) throw notChanged();
    },

    async fetchSavedFilters(projectId) {
        const { data, error } = await supabase
            .from("saved_filters")
            .select(COLUMNS)
            .eq("project_id", projectId)
            .order("name")
            .order("id");
        if (error) throw error;
        return data.map((row) => mapSavedFilter(row));
    },

    async updateSavedFilter(filterId, patch) {
        const { data, error } = await supabase
            .from("saved_filters")
            .update({
                ...(patch.name === undefined ? {} : { name: patch.name }),
                ...(patch.search === undefined ? {} : { query: patch.search }),
                ...(patch.visibility === undefined
                    ? {}
                    : { visibility: patch.visibility }),
            })
            .eq("id", filterId)
            .select(COLUMNS);
        if (error) throw error;
        const [row] = data;
        if (!row) throw notChanged();
        return mapSavedFilter(row);
    },
};

function mapSavedFilter(
    row: Pick<
        SavedFilterRow,
        | "author_id"
        | "id"
        | "name"
        | "project_id"
        | "query"
        | "updated_at"
        | "visibility"
    >
): SavedFilter {
    return {
        ...(row.author_id ? { authorId: row.author_id } : {}),
        id: row.id,
        name: row.name,
        projectId: row.project_id,
        search: toListSearch(row.query),
        updatedAt: row.updated_at,
        visibility: row.visibility === "team" ? "team" : "personal",
    };
}

/** The filter is gone, or RLS hides it from this person: nothing changed. */
function notChanged(): Error {
    return Object.assign(new Error("Saved filter not found"), {
        code: "42501",
    });
}

function toListSearch(query: unknown): ListSearch {
    if (!query || typeof query !== "object") return {};
    const search: ListSearch = {};
    for (const key of QUERY_KEYS) {
        const value = (query as Record<string, unknown>)[key];
        if (typeof value === "string") search[key] = value;
    }
    return search;
}
