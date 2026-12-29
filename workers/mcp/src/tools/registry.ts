import { inputJsonSchema, toolArgumentsOf } from "../tool-input.ts";
import {
    type ToolContext,
    type ToolDefinition,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";
import { ADD_COMMENT_TOOL } from "./add-comment.ts";
import { ARCHIVE_TASK_TOOL } from "./archive-task.ts";
import { CHANGE_STATUS_TOOL } from "./change-status.ts";
import { CREATE_LABEL_TOOL } from "./create-label.ts";
import { CREATE_TASK_TOOL } from "./create-task.ts";
import { DELETE_COMMENT_TOOL } from "./delete-comment.ts";
import { GET_GUIDE_TOOL } from "./get-guide.ts";
import { GET_TASK_ACTIVITY_TOOL } from "./get-task-activity.ts";
import { GET_TASK_IMAGE_TOOL } from "./get-task-image.ts";
import { GET_TASK_TEXT_TOOL } from "./get-task-text.ts";
import { GET_TASK_TOOL } from "./get-task.ts";
import { LINK_TASKS_TOOL } from "./link-tasks.ts";
import { LIST_BOARDS_TOOL } from "./list-boards.ts";
import { LIST_COMMENTS_TOOL } from "./list-comments.ts";
import { LIST_CUSTOM_FIELDS_TOOL } from "./list-custom-fields.ts";
import { LIST_EPICS_TOOL } from "./list-epics.ts";
import { LIST_LABELS_TOOL } from "./list-labels.ts";
import { LIST_MEMBERS_TOOL } from "./list-members.ts";
import { LIST_PROJECTS_TOOL } from "./list-projects.ts";
import { LIST_SPRINTS_TOOL } from "./list-sprints.ts";
import { LIST_TASKS_TOOL } from "./list-tasks.ts";
import { RESTORE_TASK_TOOL } from "./restore-task.ts";
import { SET_CUSTOM_FIELD_TOOL } from "./set-custom-field.ts";
import { UNLINK_TASKS_TOOL } from "./unlink-tasks.ts";
import { UNWATCH_TASK_TOOL } from "./unwatch-task.ts";
import { UPDATE_COMMENT_TOOL } from "./update-comment.ts";
import { UPDATE_TASK_TOOL } from "./update-task.ts";
import { WATCH_TASK_TOOL } from "./watch-task.ts";
import { WHOAMI_TOOL } from "./whoami.ts";

/** Every tool, in the order tools/list gives them. */
export const TOOLS: ToolDefinition[] = [
    WHOAMI_TOOL,
    GET_GUIDE_TOOL,
    LIST_PROJECTS_TOOL,
    LIST_BOARDS_TOOL,
    LIST_MEMBERS_TOOL,
    LIST_EPICS_TOOL,
    LIST_LABELS_TOOL,
    CREATE_LABEL_TOOL,
    LIST_SPRINTS_TOOL,
    LIST_TASKS_TOOL,
    GET_TASK_TOOL,
    LIST_COMMENTS_TOOL,
    GET_TASK_TEXT_TOOL,
    GET_TASK_IMAGE_TOOL,
    CREATE_TASK_TOOL,
    UPDATE_TASK_TOOL,
    CHANGE_STATUS_TOOL,
    ADD_COMMENT_TOOL,
    UPDATE_COMMENT_TOOL,
    DELETE_COMMENT_TOOL,
    ARCHIVE_TASK_TOOL,
    RESTORE_TASK_TOOL,
    LIST_CUSTOM_FIELDS_TOOL,
    SET_CUSTOM_FIELD_TOOL,
    GET_TASK_ACTIVITY_TOOL,
    WATCH_TASK_TOOL,
    UNWATCH_TASK_TOOL,
    LINK_TASKS_TOOL,
    UNLINK_TASKS_TOOL,
];

export async function callTool(
    name: string,
    rawArguments: unknown,
    context: ToolContext
): Promise<ToolResult> {
    const tool = TOOLS.find((item) => item.name === name);
    if (!tool) {
        throw new ToolInputError(`Unknown tool: ${name}`);
    }
    return tool.handler(toolArgumentsOf(tool, rawArguments), context);
}

export function toolListPayload() {
    return {
        tools: TOOLS.map((tool) => ({
            annotations: { readOnlyHint: tool.readOnly },
            description: tool.description,
            inputSchema: inputJsonSchema(tool.input),
            name: tool.name,
        })),
    };
}
