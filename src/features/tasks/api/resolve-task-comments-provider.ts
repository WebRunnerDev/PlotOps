import type { TaskCommentsProvider } from "@/features/tasks/api/task-comments-provider";

import { guestTaskCommentsProvider } from "@/features/tasks/api/guest-task-comments-provider";
import { supabaseTaskCommentsProvider } from "@/features/tasks/api/supabase-task-comments-provider";

/** Pick the Comments provider for the current session. */
export function resolveTaskCommentsProvider(
    isGuest: boolean
): TaskCommentsProvider {
    return isGuest ? guestTaskCommentsProvider : supabaseTaskCommentsProvider;
}
