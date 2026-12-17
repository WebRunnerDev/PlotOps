import type {
    EpicColor,
    TaskAssignee,
    TaskPriority,
    TaskType,
} from "@/entities/task";

/** The Comment a List row was found by. */
export type ListCommentMatch = {
    /** Display name; absent when the author was deleted. */
    authorName?: string;
    createdAt: string;
    id: string;
    /** Part of the Comment around the hit. */
    snippet: string;
};

/** One page of the List and the number of every match. */
export type ListPage = {
    /**
     * Every matching Task found through a Comment, by id: set when this page
     * searched the Comments (no `commentTaskIds` was passed in). The next
     * pages of the same query pass it back.
     */
    commentTaskIds?: string[];
    tasks: ListTask[];
    total: number;
};

/** One row of the List: a Task with what its table cells show. */
export type ListTask = {
    archivedAt?: string;
    assignee?: TaskAssignee;
    author?: TaskAssignee;
    boardId: string;
    boardName: string;
    /** Name of the Task's column on its own Board; absent when none matches. */
    columnName?: string;
    /**
     * Why a Comment matched the text: the newest matching Comment; absent
     * when Comments were not searched or none matched.
     */
    commentMatch?: ListCommentMatch;
    createdAt: string;
    /** ISO calendar date `YYYY-MM-DD`. */
    deadline?: string;
    /** The Task's Epic; a Subtask's is its Parent Task's. */
    epic?: { color?: EpicColor; id: string; key: string; title: string };
    estimate?: number;
    hasOpenBlocker: boolean;
    hasPr: boolean;
    id: string;
    /** The Task sits in its Board's Done column. */
    isDone: boolean;
    key: string;
    labelIds: string[];
    parentId?: string;
    parentKey?: string;
    priority?: TaskPriority;
    prMerged: boolean;
    sprintId?: string;
    sprintName?: string;
    status: string;
    title: string;
    type: TaskType;
    /** Last Activity on the Task, else its creation. */
    updatedAt: string;
};
