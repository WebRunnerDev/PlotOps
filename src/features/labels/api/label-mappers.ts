import type { LabelColor, ProjectLabel } from "@/features/labels/model/types";

import { LABEL_COLORS } from "@/features/labels/model/constants";

export type DatabaseLabel = {
    color: string;
    custom_color: null | string;
    id: string;
    name: string;
    project_id: string;
};

const KNOWN_LABEL_COLORS = new Set<string>(LABEL_COLORS);

export function mapDatabaseLabel(row: DatabaseLabel): ProjectLabel {
    return {
        color: toLabelColor(row.color),
        customColor: row.custom_color ?? undefined,
        id: row.id,
        name: row.name,
        projectId: row.project_id,
    };
}

function toLabelColor(value: string): LabelColor {
    return KNOWN_LABEL_COLORS.has(value) ? (value as LabelColor) : "gray";
}
