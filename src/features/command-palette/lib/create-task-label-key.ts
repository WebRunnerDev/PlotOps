import type { CommandPaletteTaskType } from "@/features/command-palette/model/rules";

/** The palette's "Create <type>: <title>" text for a Task type. */
export function createTaskLabelKey(
    taskType: CommandPaletteTaskType
):
    | "command:createBugWithTitle"
    | "command:createEpicWithTitle"
    | "command:createStoryWithTitle"
    | "command:createTaskWithTitle" {
    if (taskType === "bug") return "command:createBugWithTitle";
    if (taskType === "story") return "command:createStoryWithTitle";
    if (taskType === "epic") return "command:createEpicWithTitle";
    return "command:createTaskWithTitle";
}
