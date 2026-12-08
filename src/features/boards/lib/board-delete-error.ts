/**
 * The toast text for a failed Board delete. The dialog checks for Tasks and
 * the last Board before it offers Delete, so the `boards` delete triggers only
 * refuse after a race (a Task added meanwhile, another Board deleted
 * meanwhile). Their English exception text is matched here and never shown.
 */
export function boardDeleteErrorMessage(
    t: (key: string) => string,
    error: unknown
): string {
    const message = errorMessage(error);
    if (message.includes("still has tasks")) return t("boards.deleteHasTasks");
    if (message.includes("last board")) return t("boards.deleteLastBoard");
    return t("boards.deleteFailed");
}

function errorMessage(error: unknown): string {
    if (typeof error !== "object" || error === null) return "";
    const { message } = error as { message?: unknown };
    return typeof message === "string" ? message : "";
}
