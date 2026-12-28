/** URL search of the notifications page. */
export type NotificationsSearch = {
    limit?: number;
    offset?: number;
    projectId?: string;
    q?: string;
    returnBoardId?: string;
    returnProjectId?: string;
};

export function parseNotificationsSearch(
    search: Record<string, unknown>
): NotificationsSearch {
    return {
        limit: parseOptionalPositiveInt(search.limit),
        offset: parseOptionalNonNegativeInt(search.offset) ?? 0,
        projectId: parseOptionalString(search.projectId),
        q: parseOptionalString(search.q),
        returnBoardId: parseOptionalString(search.returnBoardId),
        returnProjectId: parseOptionalString(search.returnProjectId),
    };
}

function parseOptionalNonNegativeInt(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        return Math.floor(value);
    }
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed >= 0) {
            return Math.floor(parsed);
        }
    }
    return undefined;
}

function parseOptionalPositiveInt(value: unknown): number | undefined {
    const parsed = parseOptionalNonNegativeInt(value);
    return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function parseOptionalString(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}
