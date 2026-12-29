import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useAuth } from "@/features/auth";
import { isGuest } from "@/features/guest-mode";
import { loadNotificationSearchCopy } from "@/features/notifications/api/notification-search-copy";
import { resolveNotificationsProvider } from "@/features/notifications/api/resolve-notifications-provider";
import { notificationsKeys } from "@/features/notifications/model/query-keys";
import { catchUpAfterReconnect } from "@/shared/api/realtime-catch-up";
import { createRealtimeChannelRegistry } from "@/shared/api/realtime-channel-registry";
import { INBOX_STALE_TIME_MS } from "@/shared/api/stale-times";
import { supabase } from "@/shared/api/supabase";

const joinNotificationsChannel = createRealtimeChannelRegistry();

export function useMarkAllNotificationsRead() {
    const queryClient = useQueryClient();
    const provider = resolveNotificationsProvider(isGuest());
    return useMutation({
        mutationFn: (input: { projectId?: string }) =>
            provider.markAllRead(input),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: notificationsKeys.all,
            });
        },
    });
}

export function useMarkNotificationRead() {
    const queryClient = useQueryClient();
    const provider = resolveNotificationsProvider(isGuest());
    return useMutation({
        mutationFn: (notificationIds: string[]) =>
            provider.markRead(notificationIds),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: notificationsKeys.all,
            });
        },
    });
}

export function useMarkNotificationUnread() {
    const queryClient = useQueryClient();
    const provider = resolveNotificationsProvider(isGuest());
    return useMutation({
        mutationFn: (notificationIds: string[]) =>
            provider.markUnread(notificationIds),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: notificationsKeys.all,
            });
        },
    });
}

export function useNotificationsList(input: {
    cleanupFirst?: boolean;
    enabled?: boolean;
    limit?: number;
    offset?: number;
    projectId?: string;
    q?: string;
}) {
    const limit = input.limit ?? 20;
    const offset = input.offset ?? 0;
    const cleanupFirst = input.cleanupFirst ?? false;
    const provider = resolveNotificationsProvider(isGuest());

    return useQuery({
        enabled: input.enabled ?? true,
        gcTime: 5 * 60 * 1000,
        queryFn: async () => {
            // Search matches the copy of every UI language.
            if (input.q?.trim()) await loadNotificationSearchCopy();
            return provider.fetchNotifications({
                cleanupFirst,
                limit,
                offset,
                projectId: input.projectId,
                q: input.q,
            });
        },
        queryKey: notificationsKeys.list({
            limit,
            offset,
            projectId: input.projectId,
            q: input.q,
        }),
        refetchOnWindowFocus: false,
        staleTime: INBOX_STALE_TIME_MS,
    });
}

export function useNotificationsRealtime() {
    const queryClient = useQueryClient();
    const { user } = useAuth();
    const userId = user?.id;
    const guest = isGuest();

    // Keyed on the id: on tab focus auth-js emits SIGNED_IN
    // (_recoverAndRefresh), and USER_UPDATED, each with a new `user` object
    // for the same user; that must not tear the channel down.
    useEffect(() => {
        if (guest || !userId) return;

        return subscribeNotificationChannel(userId, () => {
            void queryClient.invalidateQueries({
                queryKey: notificationsKeys.all,
            });
        });
    }, [guest, queryClient, userId]);
}

export function useUnreadNotificationsCount(input?: { projectId?: string }) {
    const provider = resolveNotificationsProvider(isGuest());

    return useQuery({
        gcTime: 5 * 60 * 1000,
        queryFn: () => provider.countUnread({ projectId: input?.projectId }),
        queryKey: notificationsKeys.unreadCount(input?.projectId),
        staleTime: INBOX_STALE_TIME_MS,
    });
}

function subscribeNotificationChannel(
    recipientId: string,
    onNotificationsChange: () => void
): () => void {
    return joinNotificationsChannel(recipientId, () =>
        supabase
            .channel(`notifications:${recipientId}:${crypto.randomUUID()}`)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    filter: `recipient_id=eq.${recipientId}`,
                    schema: "public",
                    table: "notifications",
                },
                onNotificationsChange
            )
            .subscribe(catchUpAfterReconnect(onNotificationsChange))
    );
}
