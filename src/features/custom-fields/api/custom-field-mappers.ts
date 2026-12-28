import type { ProjectCustomField } from "@/features/custom-fields/model/types";
import type { Tables } from "@/shared/api/database";

type DatabaseCustomFieldDefinition = Pick<
    Tables<"custom_field_definitions">,
    "applies_to" | "id" | "name" | "position" | "project_id" | "system_key"
>;

export function mapDatabaseCustomField(
    row: DatabaseCustomFieldDefinition
): ProjectCustomField {
    return {
        appliesTo: [...row.applies_to],
        id: row.id,
        name: row.name,
        position: row.position,
        projectId: row.project_id,
        systemKey: row.system_key === "description" ? "description" : undefined,
    };
}
