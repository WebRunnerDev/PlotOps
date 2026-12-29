import { z } from "zod";

import { displayName, firstOf } from "../profiles.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_MEMBERS_INPUT = z.strictObject({ project_id: z.string() });

export const LIST_MEMBERS_TOOL = defineTool({
    description:
        "List people in a project's team (owner and members, any role) with user_id, display name and role. Use user_id for assignee_id or @mentions.",
    handler: listMembers,
    input: LIST_MEMBERS_INPUT,
    name: "list_members",
    readOnly: true,
});

/** Team Owner + Team Members of the Project's Team — the assignee picker set. */
async function listMembers(
    arguments_: z.infer<typeof LIST_MEMBERS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");

    const { data: projects, error: projectError } = await context.supabase
        .from("projects")
        .select("id, team_id, team:teams!projects_team_id_fkey(owner_id)")
        .eq("id", projectId)
        .limit(1);
    if (projectError) throw new Error(projectError.message);
    const project = projects?.[0];
    if (!project) throw new Error("Project not found");
    const ownerId = firstOf(project.team)?.owner_id ?? null;

    const { data: memberRows, error: membersError } = await context.supabase
        .from("team_members")
        .select(
            "user_id, role, profile:profiles!team_members_user_id_fkey(id, username, first_name, last_name)"
        )
        .eq("team_id", project.team_id)
        .order("created_at", { ascending: true });
    if (membersError) throw new Error(membersError.message);

    type Member = {
        is_owner: boolean;
        name: string;
        role: null | string;
        user_id: string;
        username: null | string;
    };
    const byId = new Map<string, Member>();

    if (ownerId) {
        const { data: owners, error: ownerError } = await context.supabase
            .from("profiles")
            .select("id, username, first_name, last_name")
            .eq("id", ownerId)
            .limit(1);
        if (ownerError) throw new Error(ownerError.message);
        const owner = owners?.[0];
        byId.set(ownerId, {
            is_owner: true,
            name: displayName(owner),
            role: "owner",
            user_id: ownerId,
            username: owner?.username ?? null,
        });
    }

    for (const row of memberRows ?? []) {
        if (byId.has(row.user_id)) continue;
        const profile = firstOf(row.profile);
        byId.set(row.user_id, {
            is_owner: false,
            name: displayName(profile),
            role: row.role,
            user_id: row.user_id,
            username: profile?.username ?? null,
        });
    }

    return {
        text: jsonText({
            members: [...byId.values()].toSorted((left, right) =>
                left.name.localeCompare(right.name)
            ),
        }),
    };
}
