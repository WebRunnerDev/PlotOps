import { optionalUuid, type ToolContext, ToolInputError } from "./tool-io.ts";

/**
 * Refusals the Task tools answer with. A lookup that names no one Project gets
 * the ids to choose from, up to MAX_REFUSAL_CHOICES, and past that how to find
 * the rest; an update saved only in part gets the fields that were saved.
 */

/** Most Tasks or Projects a refusal names for the retry to choose from. */
const MAX_REFUSAL_CHOICES = 20;

/** Fields that each bound list_tasks to one Project; it needs one of them. */
const LIST_TASKS_SCOPE_FIELDS = [
    "project_id",
    "board_id",
    "epic_id",
    "parent_id",
    "sprint_id",
    "label_id",
] as const;

/** The same fields as prose: "project_id, board_id, … or label_id". */
export const LIST_TASKS_SCOPE = `${LIST_TASKS_SCOPE_FIELDS.slice(0, -1).join(", ")} or ${LIST_TASKS_SCOPE_FIELDS.at(-1)}`;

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
        `${taskKey} exists in several Projects; pass one project_id with task_key: ${choicesOf(matches, "and more; ask the user which Project")}`
    );
}

/** `update_task` saved some fields before the Sprint change was refused: says which. */
export function partialSaveRefusal(saved: string[], cause: unknown): Error {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return new Error(
        `Saved ${saved.join(", ")}; only the Sprint change was refused: ${reason}`,
        { cause }
    );
}

/** Refuses a list_tasks call that passes none of LIST_TASKS_SCOPE_FIELDS. */
export async function requireListTasksScope(
    arguments_: Partial<
        Record<(typeof LIST_TASKS_SCOPE_FIELDS)[number], string>
    >,
    context: ToolContext
): Promise<void> {
    const isScoped = LIST_TASKS_SCOPE_FIELDS.some((field) =>
        optionalUuid(arguments_[field], field)
    );
    if (!isScoped) throw await missingScopeRefusal(context);
}

/** The first MAX_REFUSAL_CHOICES choices, then `more` when some are left out. */
function choicesOf(choices: string[], more: string): string {
    if (choices.length === 0) return "none";
    return [
        ...choices.slice(0, MAX_REFUSAL_CHOICES),
        ...(choices.length > MAX_REFUSAL_CHOICES ? [more] : []),
    ].join("; ");
}

/** list_tasks's refusal of a call no Project bounds, with the ids to pass. */
async function missingScopeRefusal(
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
        `list_tasks needs ${LIST_TASKS_SCOPE}. Your Projects: ${choicesOf(projects, "and more (list_projects with limit 100)")}`
    );
}
