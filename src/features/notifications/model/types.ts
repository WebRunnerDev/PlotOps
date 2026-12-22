/** Watcher / always-on previous-Assignee metadata. */
export type AssigneeChangeMetadata = {
    assignee?: null | { id: string; name: string };
    /** Always-on row for the previous Assignee (not Watcher fan-out). */
    audience?: "previous_assignee";
    previousAssignee?: null | { id: string; name: string };
    source?: "app" | "github_webhook";
};

export type AssignmentMetadata = {
    /** Absent on Guest seed rows, which carry only the Actor. */
    assignee?: { id: string; name: string };
    previousAssignee?: null | { id: string; name: string };
    source?: "app" | "github_webhook";
};

export type AuthorChangeMetadata = {
    author: { id: string; name: string };
    previousAuthor?: null | { id: string; name: string };
    source?: "app" | "github_webhook";
};

export type BoardMoveMetadata = {
    fromBoard: { id: string; name: string };
    fromStatus?: null | { id: string; name: string };
    source?: "app" | "github_webhook";
    toBoard: { id: string; name: string };
    toStatus?: null | { id: string; name: string };
};

/** Watcher Comment create. */
export type CommentMetadata = {
    commentId: string;
    source?: "app" | "github_webhook";
};

export type DeadlineChangeMetadata = {
    from: null | string;
    source?: "app" | "github_webhook";
    to: null | string;
};

/** Always-on Mention — source is Description vs Comment (not app/webhook). */
export type MentionMetadata = {
    /** Not guaranteed by the jsonb row: read it as `actor?.name`. */
    actor?: { id: string; name: string };
    commentId?: string;
    source: MentionSource;
};

export type MentionSource = "comment" | "description";

export type Notification = {
    /** Who caused it; null when unknown (rows created before Actors were stored). */
    actor: NotificationActor | null;
    createdAt: string;
    id: string;
    kind: NotificationKind;
    metadata: NotificationMetadata;
    projectId: string;
    readAt: null | string;
    taskId: string;
    taskKey: string;
    taskTitle: string;
};

/**
 * Who caused a Notification: a teammate, or the GitHub webhook.
 * `name` is empty when the teammate's profile is no longer visible.
 */
export type NotificationActor =
    | { avatarUrl: null | string; id: string; kind: "user"; name: string }
    | { kind: "github" };

/** Closed structural set — do not invent kinds beyond this list. */
export type NotificationKind =
    | "assignee_change"
    | "assignment"
    | "author_change"
    | "board_move"
    | "comment"
    | "deadline_change"
    | "description_change"
    | "estimate_change"
    | "labels_change"
    | "mention"
    | "priority_change"
    | "sprint_change"
    | "status_change"
    | "subtask_change"
    | "title_change";

export type NotificationMetadata =
    | AssigneeChangeMetadata
    | AssignmentMetadata
    | AuthorChangeMetadata
    | BoardMoveMetadata
    | CommentMetadata
    | DeadlineChangeMetadata
    | MentionMetadata
    | PriorityChangeMetadata
    | Record<string, unknown>
    | StatusChangeMetadata
    | SubtaskChangeMetadata;

export type PriorityChangeMetadata = {
    from: string;
    source?: "app" | "github_webhook";
    to: string;
};

export type StatusChangeMetadata = {
    from: { id: string; name: string };
    source?: "app" | "github_webhook";
    to: { id: string; name: string };
};

export type SubtaskChangeMetadata = {
    action: "closed" | "created";
    source?: "app" | "github_webhook";
    subtaskKey: string;
};

export type TaskWatcher = {
    avatarUrl: null | string;
    name: string;
    userId: string;
};
