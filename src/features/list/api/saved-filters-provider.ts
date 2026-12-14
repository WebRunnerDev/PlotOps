import type { ListSearch } from "@/features/list/lib/list-query";
import type {
    SavedFilter,
    SavedFilterVisibility,
} from "@/features/list/lib/saved-filter";

/** What a Saved filter is saved with: its name, who sees it, its query. */
export type SavedFilterInput = {
    name: string;
    /** The query as `toStoredListSearch` writes it. */
    search: ListSearch;
    visibility: SavedFilterVisibility;
};

/**
 * Reads and writes Saved filters in `saved_filters` or the Guest sandbox. A
 * write the viewer may not make is refused with an error, never reported done.
 */
export type SavedFiltersProvider = {
    createSavedFilter(
        projectId: string,
        input: SavedFilterInput
    ): Promise<SavedFilter>;
    deleteSavedFilter(filterId: string): Promise<void>;
    /** Team filters of the Project and the viewer's personal ones, by name. */
    fetchSavedFilters(projectId: string): Promise<SavedFilter[]>;
    updateSavedFilter(
        filterId: string,
        patch: Partial<SavedFilterInput>
    ): Promise<SavedFilter>;
};
