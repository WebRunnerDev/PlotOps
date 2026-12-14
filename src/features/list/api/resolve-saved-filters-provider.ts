import type { SavedFiltersProvider } from "@/features/list/api/saved-filters-provider";

import { guestSavedFiltersProvider } from "@/features/list/api/guest-saved-filters";
import { supabaseSavedFiltersProvider } from "@/features/list/api/supabase-saved-filters";

/** Guest Mode keeps Saved filters in the sandbox; a real account in `saved_filters`. */
export function resolveSavedFiltersProvider(
    isGuest: boolean
): SavedFiltersProvider {
    return isGuest ? guestSavedFiltersProvider : supabaseSavedFiltersProvider;
}
