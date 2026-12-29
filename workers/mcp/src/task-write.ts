import { EPIC_COLORS } from "@domain/task-values.ts";

import { requireUuid, ToolInputError } from "./tool-io.ts";

/** Field checks that create_task and update_task share. */

/** Alphabetical, as the tools list them. */
export const EPIC_COLOR_NAMES = EPIC_COLORS.toSorted();

export const KNOWN_EPIC_COLORS = new Set<string>(EPIC_COLORS);

/** create_task's refusal of a colour outside EPIC_COLORS; update_task adds ", or null". */
export const EPIC_COLOR_REFUSAL = `epic_color must be one of ${EPIC_COLOR_NAMES.join(", ")}`;

/**
 * A Deadline as a real calendar date `YYYY-MM-DD`. Postgres `::date` would
 * also read 'tomorrow', 'epoch', '05/12/2026' (MDY) or '20261231'.
 */
export function deadlineOf(value: string): string {
    const text = value.trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    const date = match ? new Date(`${text}T00:00:00Z`) : undefined;
    if (
        !match ||
        !date ||
        Number.isNaN(date.getTime()) ||
        date.getUTCFullYear() !== Number(match[1]) ||
        date.getUTCMonth() + 1 !== Number(match[2]) ||
        date.getUTCDate() !== Number(match[3])
    ) {
        throw new ToolInputError("deadline must be YYYY-MM-DD");
    }
    return text;
}

export function labelIdsOf(value: string[]): string[] {
    return value.map((id) => requireUuid(id, "label_ids[]"));
}
