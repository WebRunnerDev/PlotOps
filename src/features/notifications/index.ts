export {
    applyGuestCommentWatchEnrollment,
    applyGuestStakeWatchEnrollment,
} from "./api/guest-task-watchers";
export { applyCommentWatchEnrollment } from "./lib/apply-comment-watch-enrollment";

export type { StakePersonIds } from "./lib/apply-stake-watch-enrollment";

export { canManageTaskWatch } from "./lib/can-manage-task-watch";

export { notificationsKeys } from "./model/query-keys";

export type {
    AssigneeChangeMetadata,
    AssignmentMetadata,
    AuthorChangeMetadata,
    BoardMoveMetadata,
    CommentMetadata,
    MentionMetadata,
    MentionSource,
    Notification,
    NotificationActor,
    NotificationKind,
    NotificationMetadata,
    PriorityChangeMetadata,
    StatusChangeMetadata,
    SubtaskChangeMetadata,
    TaskWatcher,
} from "./model/types";

export {
    useCleanupNotificationsForUser,
    useMarkAllNotificationsRead,
    useMarkNotificationRead,
    useMarkNotificationUnread,
    useNotificationsList,
    useNotificationsRealtime,
    useUnreadNotificationsCount,
} from "./model/use-notifications";
export { useOpenNotification } from "./model/use-open-notification";
export {
    useAddTaskWatcher,
    useRemoveTaskWatcher,
    useTaskWatchers,
    useToggleTaskWatch,
} from "./model/use-task-watchers";
