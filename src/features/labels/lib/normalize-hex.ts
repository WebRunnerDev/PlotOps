import { isValidHexColor } from "@/features/labels/model/constants";

/** Normalize a hex string to lowercase `#rrggbb`, expanding shorthand. Returns undefined if invalid. */
export function normalizeHex(value: string): string | undefined {
    const trimmed = value.trim().toLowerCase();
    if (!isValidHexColor(trimmed)) return undefined;
    if (trimmed.length === 4) {
        const [, r, g, b] = trimmed;
        return `#${r}${r}${g}${g}${b}${b}`;
    }
    return trimmed;
}
