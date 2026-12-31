/**
 * Physical F key, no modifiers, outside a field where it types a letter — same
 * position as А on Russian ЙЦУКЕН.
 */
export function isExitFullscreenKey(
    event: Pick<
        KeyboardEvent,
        "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "target"
    >
): boolean {
    if (event.metaKey || event.ctrlKey || event.altKey) {
        return false;
    }

    const target = event.target as HTMLElement | null;
    if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
    ) {
        return false;
    }

    if (event.code === "KeyF") {
        return true;
    }

    const key = event.key.toLowerCase();
    return key === "f" || key === "а";
}
