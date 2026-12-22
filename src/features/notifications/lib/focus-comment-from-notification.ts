import type { Notification } from "@/features/notifications/model/types";

import { readNotificationMetadata } from "./parse-notification-metadata";

/** Comment id to focus when opening a Comment Mention Notification. */
export function focusCommentIdFromNotification(
    notification: Notification
): string | undefined {
    if (notification.kind !== "mention") {
        return undefined;
    }

    const metadata = readNotificationMetadata("mention", notification.metadata);
    if (metadata?.source !== "comment") {
        return undefined;
    }

    return metadata.commentId || undefined;
}
