import type { NotificationsProvider } from "@/features/notifications/api/notifications-provider";

import { guestNotificationsProvider } from "@/features/notifications/api/guest-notifications-provider";
import { supabaseNotificationsProvider } from "@/features/notifications/api/supabase-notifications-provider";

/** Pick the Notifications provider for the current session. */
export function resolveNotificationsProvider(
    isGuest: boolean
): NotificationsProvider {
    return isGuest ? guestNotificationsProvider : supabaseNotificationsProvider;
}
