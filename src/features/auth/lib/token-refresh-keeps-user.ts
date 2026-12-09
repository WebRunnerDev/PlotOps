import type { AuthChangeEvent } from "@supabase/supabase-js";

/**
 * A token refresh for the user already signed in changes only the session.
 * Handing the app a new `user` object for it re-ran everything keyed on that
 * object about hourly: the Notifications channel resubscribed and the router
 * reloaded. Another user, or no user applied yet, still goes through in full.
 *
 * So does a refresh while the boot is still running: the boot's event may have
 * applied the user but still be loading the Profile, and that refresh takes
 * over the boot (it supersedes the boot's event), so it must load the Profile
 * before it ends the boot.
 */
export function tokenRefreshKeepsUser({
    appliedUserId,
    bootFinished,
    event,
    nextUserId,
}: {
    appliedUserId: null | string;
    bootFinished: boolean;
    event: AuthChangeEvent;
    nextUserId: null | string;
}): boolean {
    return (
        event === "TOKEN_REFRESHED" &&
        bootFinished &&
        appliedUserId !== null &&
        appliedUserId === nextUserId
    );
}
