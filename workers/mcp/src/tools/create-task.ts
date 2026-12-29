import { isEpicColor } from "@domain/task-values.ts";
import {
    TASK_DESCRIPTION_MAX_LENGTH,
    TASK_TITLE_MAX_LENGTH,
} from "@domain/text-limits.ts";
import { z } from "zod";

import type { Json } from "../../../../src/shared/api/database.types.ts";

import { ACTIVE_SPRINT, activeSprintIdOf } from "../active-sprint.ts";
import { GIT_NAMING_DESCRIPTION, gitNamingOf } from "../git-naming.ts";
import { assertRichText, RICH_TEXT_SCHEMA_DESCRIPTION } from "../rich-text.ts";
import { TASK_DETAIL_SELECT } from "../selects.ts";
import { rpcResult } from "../supabase.ts";
import { TASK_ECHO_DESCRIPTION, taskPreviewOf } from "../task-content.ts";
import {
    deadlineOf,
    EPIC_COLOR_NAMES,
    EPIC_COLOR_REFUSAL,
    labelIdsOf,
} from "../task-write.ts";
import {
    ESTIMATE_INPUT,
    PRIORITY_INPUT,
    TASK_TYPE_INPUT,
} from "../tool-fields.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    optionalUuid,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const CREATE_TASK_INPUT = z.strictObject({
    assignee_id: z
        .string()
        .nullable()
        .describe("user_id from list_members")
        .optional(),
    board_id: z.string(),
    deadline: z.string().nullable().describe("Date, YYYY-MM-DD").optional(),
    description: z.string().describe(RICH_TEXT_SCHEMA_DESCRIPTION).optional(),
    epic_color: z
        .string()
        .describe(
            `Badge colour, only for task_type epic: ${EPIC_COLOR_NAMES.join(", ")}`
        )
        .optional(),
    epic_id: z
        .string()
        .describe(
            "Epic this task belongs to (id from list_epics). Not for Subtasks or Epics."
        )
        .optional(),
    estimate: ESTIMATE_INPUT,
    label_ids: z
        .array(z.string())
        .describe("Label ids from list_labels")
        .optional(),
    parent_id: z
        .string()
        .describe(
            "Parent Task id: makes this a Subtask. Parent cannot be an Epic or a Subtask."
        )
        .optional(),
    priority: PRIORITY_INPUT,
    project_id: z.string().optional(),
    sprint_id: z
        .string()
        .describe(
            "Draft or Active Sprint on this board (list_sprints), or \"active\" for the board's Active Sprint (refused with the choices when it has none or several). Omitted: the Backlog, or for a Subtask its parent's open Sprint. When it is unclear the work is for now, omit it, then tell the user where the Task landed (the result's task.sprint; null = Backlog) and that it can be moved to the Active Sprint."
        )
        .optional(),
    status: z.string().describe("Board column id").optional(),
    task_type: TASK_TYPE_INPUT,
    title: z.string(),
});

export const CREATE_TASK_TOOL = defineTool({
    description: `Create a task on a board. Status defaults to the first column; type defaults to the board setting (for a Subtask, the setting of its parent's board); author is the signed-in user. Set relations with fields, not description text: assignee_id (list_members), epic_id (list_epics), parent_id (creates a Subtask on the parent's board in one step: status is kept in the parent's board column with the same id and name, else the same name, else the same id, else the first column; it joins the parent's open Sprint, or keeps sprint_id on the parent's board when the parent has none, so with parent_id pass sprint_id only for a parent without an open Sprint). Add blocks/relates_to links afterwards with link_tasks. The result's task.sprint is where it landed (null = Backlog). ${TASK_ECHO_DESCRIPTION} ${GIT_NAMING_DESCRIPTION}`,
    handler: createTask,
    input: CREATE_TASK_INPUT,
    name: "create_task",
    readOnly: false,
});

async function createTask(
    arguments_: z.infer<typeof CREATE_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const boardId = requireUuid(arguments_.board_id, "board_id");
    const title = nonBlank(arguments_.title, "title");
    if (title.length > TASK_TITLE_MAX_LENGTH) {
        throw new ToolInputError(
            `title must be at most ${TASK_TITLE_MAX_LENGTH} characters`
        );
    }

    const options: Record<string, Json> = {};
    const projectId = optionalUuid(arguments_.project_id, "project_id");
    if (projectId) options.project_id = projectId;

    const status = arguments_.status?.trim();
    if (status) options.status = status;

    const taskType = arguments_.task_type;
    if (taskType) options.task_type = taskType;

    if (arguments_.priority !== undefined) {
        options.priority = arguments_.priority;
    }

    if (arguments_.assignee_id !== undefined) {
        options.assignee_id =
            arguments_.assignee_id === null
                ? null
                : requireUuid(arguments_.assignee_id, "assignee_id");
    }

    const wantsActiveSprint = arguments_.sprint_id === ACTIVE_SPRINT;
    const sprintId = wantsActiveSprint
        ? undefined
        : optionalUuid(arguments_.sprint_id, "sprint_id");
    if (sprintId) options.sprint_id = sprintId;

    const epicId = optionalUuid(arguments_.epic_id, "epic_id");
    if (epicId) options.epic_id = epicId;

    const epicColor = arguments_.epic_color?.trim();
    if (epicColor) {
        if (!isEpicColor(epicColor)) {
            throw new ToolInputError(EPIC_COLOR_REFUSAL);
        }
        options.epic_color = epicColor;
    }

    const description = arguments_.description;
    if (description !== undefined) {
        if (description.length > TASK_DESCRIPTION_MAX_LENGTH) {
            throw new ToolInputError("description is too long");
        }
        assertRichText(description, "description");
        options.description = description;
    }

    const parentId = optionalUuid(arguments_.parent_id, "parent_id");
    if (parentId && (epicId || taskType === "epic")) {
        throw new ToolInputError(
            "A Subtask cannot be an Epic or carry epic_id; it belongs to its Parent Task's Epic"
        );
    }
    // create_task links the Subtask in the same transaction (#442 DB-5).
    if (parentId) options.parent_id = parentId;

    // Applied inside create_task (#517): a refused value creates nothing.
    if (arguments_.label_ids !== undefined) {
        options.label_ids = labelIdsOf(arguments_.label_ids);
    }
    if (arguments_.deadline != undefined) {
        options.deadline = deadlineOf(arguments_.deadline);
    }
    // null clears an Estimate; a new Task has none to clear.
    if (arguments_.estimate != undefined) {
        options.estimate = arguments_.estimate;
    }

    // Last, after every local check: the only read before the RPC.
    if (wantsActiveSprint) {
        options.sprint_id = await activeSprintIdOf(boardId, context);
    }

    const id = await rpcResult(
        context.supabase.rpc("create_task", {
            p_board_id: boardId,
            p_options: options,
            p_title: title,
        })
    );
    const resourceId = typeof id === "string" ? id : null;

    const { data: task, error } = await context.supabase
        .from("tasks")
        .select(TASK_DETAIL_SELECT)
        .eq("id", id)
        .single();
    if (error) throw new Error(error.message);

    return {
        resourceId,
        resourceType: "task",
        text: jsonText({
            git: gitNamingOf(task),
            task: task && taskPreviewOf(task),
        }),
    };
}
