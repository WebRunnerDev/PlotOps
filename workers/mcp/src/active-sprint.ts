import { type ToolContext, ToolInputError } from "./tool-io.ts";

/** `sprint_id` value that names the Board's one Active Sprint. */
export const ACTIVE_SPRINT = "active";

/**
 * The id of the Board's Active Sprint. A Board may run several at once
 * (ADR 0030), so none or several is refused with the ids to choose from:
 * with none, the Board's Draft Sprints, else the Backlog.
 */
export async function activeSprintIdOf(
    boardId: string,
    context: ToolContext
): Promise<string> {
    const { data, error } = await context.supabase
        .from("sprints")
        .select("id, name, state")
        .eq("board_id", boardId)
        .in("state", ["active", "draft"])
        .order("created_at");
    if (error) throw new Error(error.message);
    const active = data.filter((sprint) => sprint.state === "active");
    const [only, ...others] = active;
    if (!only) {
        if (data.length === 0) {
            throw new ToolInputError(
                "The Board has no open Sprint: put the Task in the Backlog"
            );
        }
        throw new ToolInputError(
            `The Board has no Active Sprint; pass a Draft Sprint's id as sprint_id, or put the Task in the Backlog: ${sprintChoicesOf(data)}`
        );
    }
    if (others.length > 0) {
        throw new ToolInputError(
            `The Board has ${active.length} Active Sprints; pass one id as sprint_id: ${sprintChoicesOf(active)}`
        );
    }
    return only.id;
}

/** Sprints as `id (name)` for a refusal that lists the ids to choose from. */
function sprintChoicesOf(sprints: { id: string; name: string }[]): string {
    return sprints.map((sprint) => `${sprint.id} (${sprint.name})`).join(", ");
}
