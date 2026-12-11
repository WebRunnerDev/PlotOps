import type { ListProvider } from "@/features/list/api/list-provider";

import { guestListProvider } from "@/features/list/api/guest-list";
import { supabaseListProvider } from "@/features/list/api/supabase-list";

/** Guest Mode reads the sandbox; a real account calls `list_query_tasks`. */
export function resolveListProvider(isGuest: boolean): ListProvider {
    return isGuest ? guestListProvider : supabaseListProvider;
}
