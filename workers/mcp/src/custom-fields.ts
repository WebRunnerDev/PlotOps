import type { ToolContext } from "./tool-io.ts";

const CUSTOM_FIELD_SELECT = "id, name, applies_to, position";

/** A Project's Custom field definitions in order, system rows left out. */
export function customFieldDefinitions(
    projectId: string,
    context: ToolContext
) {
    return context.supabase
        .from("custom_field_definitions")
        .select(CUSTOM_FIELD_SELECT)
        .eq("project_id", projectId)
        .is("system_key", null)
        .order("position");
}
