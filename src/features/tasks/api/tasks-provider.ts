// A write that sends a whole value (`updateTaskDetails` with `labelIds`
// replaces the Task's Label set) sends only what the user changed, built from
// the Task as it is right before that write (`fetchTaskLabelIds`), never from
// a list row or cache read earlier: a stale copy undoes a colleague's change.
import type {
    BoardTasksCache,
    ProjectEpic,
    Task,
    TaskDetails,
    TaskKeyMatch,
    TaskLinkKind,
    TaskStatus,
    TaskType,
    TeamTask,
} from "@/entities/task";
import type {
    CreateTaskRecordExtras,
    TaskRecordPatch,
    TaskRowPatch,
} from "@/features/tasks/api/tasks-api";

/**
 * Narrow Tasks data seam for Guest vs Supabase resolution.
 * Happy-path: board/project reads + create / edit / move / status DnD + archive/delete.
 */
export type TasksProvider = {
    archiveTaskRecord(taskId: string): Promise<void>;
    archiveTaskRecords(taskIds: string[]): Promise<{ archivedCount: number }>;
    clearTaskParent(taskId: string): Promise<Task>;
    createSubtaskRecord(
        parentId: string,
        title: string,
        taskType?: TaskType,
        sprintId?: string
    ): Promise<Task>;
    createTaskLinkRecord(
        sourceTaskId: string,
        targetTaskId: string,
        kind: TaskLinkKind
    ): Promise<Task>;
    createTaskRecord(
        projectId: string,
        boardId: string,
        status: TaskStatus,
        title: string,
        taskType?: TaskType,
        sprintId?: string,
        extras?: CreateTaskRecordExtras
    ): Promise<Task>;
    deleteTaskLinkRecord(linkId: string): Promise<void>;
    deleteTaskRecord(taskId: string): Promise<void>;
    /** Board and Project lists hold the light {@link Task} row (#426). */
    fetchArchivedTasks(boardId: string): Promise<Task[]>;
    fetchBoardTasks(boardId: string): Promise<BoardTasksCache>;
    fetchProjectEpics(projectId: string): Promise<ProjectEpic[]>;
    fetchProjectTasks(
        projectId: string,
        options?: { includeArchived?: boolean }
    ): Promise<Task[]>;
    /** A Task by key, archived included; `null` when none has it. */
    fetchTaskByKey(
        projectId: string,
        taskKey: string
    ): Promise<null | TaskKeyMatch>;
    /** The drawer's Description and Task Link peers; `null` once gone. */
    fetchTaskDetails(taskId: string): Promise<null | TaskDetails>;
    /** A Task's Labels as they are now; `[]` when it has none or is gone. */
    fetchTaskLabelIds(taskId: string): Promise<string[]>;
    /** Team Tasks: active non-Epic Tasks across every Project of the Team. */
    fetchTeamTasks(teamId: string): Promise<TeamTask[]>;
    /**
     * Move a Task and the given Subtasks to another Board in one step, then,
     * with `targetSprintId`, into that Draft / Active Sprint there. All or
     * nothing: a refused step (Sprint no longer open, a Done gate, a missing
     * column, the Role) leaves every Task where it was.
     */
    moveTaskTreeToBoard(move: TaskTreeMove): Promise<void>;
    /**
     * Save Board moves. An update with `keepStatus` was only renumbered: it
     * takes its position only while the Task still has `status`, and its
     * status is never written (#424).
     */
    persistTaskMoves(
        boardId: string,
        updates: Array<{
            id: string;
            keepStatus?: true;
            position: number;
            status: TaskStatus;
        }>
    ): Promise<void>;
    restoreTaskRecord(taskId: string, boardId: string): Promise<void>;
    setTaskParent(childId: string, parentId: string): Promise<Task>;
    updateTaskDetails(
        taskId: string,
        patch: TaskRecordPatch,
        labelIds?: null | string[]
    ): Promise<void>;
    updateTaskRecord(taskId: string, patch: TaskRowPatch): Promise<void>;
};

/** A Task and the Subtasks moving with it to another Board (`moveTaskTreeToBoard`). */
export type TaskTreeMove = {
    /** Subtasks of `taskId` moving with it, each to its remapped column. */
    subtasks: Array<{ status: TaskStatus; taskId: string }>;
    targetBoardId: string;
    /** Draft / Active Sprint on the target Board; `null` → Backlog. */
    targetSprintId: null | string;
    targetStatus: TaskStatus;
    taskId: string;
};
