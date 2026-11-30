export { applyCommentWatchEnrollment } from "./lib/apply-comment-watch-enrollment";
export { canManageTaskWatch } from "./lib/can-manage-task-watch";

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

export { TaskWatchersList } from "./ui/task-watchers-list";
