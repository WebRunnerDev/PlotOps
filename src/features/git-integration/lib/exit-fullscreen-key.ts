/** Physical F key, no modifiers — same position as А on Russian ЙЦУКЕН. */
export function isExitFullscreenKey(
    event: Pick<
        KeyboardEvent,
        "altKey" | "code" | "ctrlKey" | "key" | "metaKey"
    >
): boolean {
    if (event.metaKey || event.ctrlKey || event.altKey) {
        return false;
    }

    if (event.code === "KeyF") {
        return true;
    }

    const key = event.key.toLowerCase();
    return key === "f" || key === "а";
}
