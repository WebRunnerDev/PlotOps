import type { AuthChangeEvent } from "@supabase/supabase-js";

/**
 * A token refresh for the user already signed in changes only the session.
 * Handing the app a new `user` object for it re-ran everything keyed on that
 * object about hourly: the Notifications channel resubscribed and the router
 * reloaded. Another user, or no user applied yet, still goes through in full.
 */
export function tokenRefreshKeepsUser({
    appliedUserId,
    event,
    nextUserId,
}: {
    appliedUserId: null | string;
    event: AuthChangeEvent;
    nextUserId: null | string;
}): boolean {
    return (
        event === "TOKEN_REFRESHED" &&
        appliedUserId !== null &&
        appliedUserId === nextUserId
    );
}
