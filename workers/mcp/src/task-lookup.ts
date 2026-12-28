import { type ToolContext, ToolInputError } from "./tool-io.ts";

/**
 * Refusals of a Task lookup that names no one Project. Each lists the ids to
 * choose from, so the agent's next call succeeds without another read.
 */

/** Most Tasks or Projects a refusal names for the retry to choose from. */
const MAX_REFUSAL_CHOICES = 20;

/** Fields that each bound list_tasks to one Project; it needs one of them. */
export const LIST_TASKS_SCOPE =
    "project_id, board_id, epic_id, parent_id, sprint_id or label_id";

/** The refusal of a key several Projects have, with the project_id of each. */
export async function ambiguousKeyRefusal(
    taskKey: string,
    includeArchived: boolean,
    context: ToolContext
): Promise<ToolInputError> {
    let request = context.supabase
        .from("tasks")
        .select("project_id, title, project:projects(name)")
        .eq("task_key", taskKey);
    if (!includeArchived) request = request.is("archived_at", null);
    const { data, error } = await request.limit(MAX_REFUSAL_CHOICES + 1);
    if (error) throw new Error(error.message);
    const matches = data.map(
        (match) =>
            `"${match.title}" in ${match.project.name} (project_id ${match.project_id})`
    );
    return new ToolInputError(
        `${taskKey} exists in several Projects; pass one project_id with task_key: ${choicesOf(matches)}`
    );
}

/** list_tasks's refusal of a call no Project bounds, with the ids to pass. */
export async function missingScopeRefusal(
    context: ToolContext
): Promise<ToolInputError> {
    const { data, error } = await context.supabase
        .from("projects")
        .select("id, name")
        .order("name")
        .limit(MAX_REFUSAL_CHOICES + 1);
    if (error) throw new Error(error.message);
    const projects = data.map(
        (project) => `${project.name} (project_id ${project.id})`
    );
    return new ToolInputError(
        `list_tasks needs ${LIST_TASKS_SCOPE}. Your Projects: ${choicesOf(projects)}`
    );
}

/** The first MAX_REFUSAL_CHOICES choices; list_projects names the rest. */
function choicesOf(choices: string[]): string {
    if (choices.length === 0) return "none";
    return [
        ...choices.slice(0, MAX_REFUSAL_CHOICES),
        ...(choices.length > MAX_REFUSAL_CHOICES
            ? ["and more (list_projects)"]
            : []),
    ].join("; ");
}
