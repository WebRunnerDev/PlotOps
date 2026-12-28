import type { CSSProperties } from "react";

import type { LabelColor, ProjectLabel } from "./types";

/** Picker order. By hand: `labels.color` is text, limited to these by `labels_color_known`. */
export const LABEL_COLORS: LabelColor[] = [
    "red",
    "orange",
    "amber",
    "green",
    "cyan",
    "blue",
    "purple",
    "pink",
    "gray",
];

/** Text keeps 4.5:1 on its tint in both themes (`status-contrast.test.ts`). */
const LABEL_COLOR_CLASS: Record<LabelColor, string> = {
    amber: "bg-amber-500/15 text-amber-800 dark:text-amber-400 ring-amber-500/30",
    blue: "bg-sky-500/15 text-sky-800 dark:text-sky-400 ring-sky-500/30",
    cyan: "bg-cyan-500/15 text-cyan-800 dark:text-cyan-400 ring-cyan-500/30",
    gray: "bg-muted text-foreground/80 ring-foreground/15",
    green: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 ring-emerald-500/30",
    orange: "bg-orange-500/15 text-orange-800 dark:text-orange-400 ring-orange-500/30",
    pink: "bg-pink-500/15 text-pink-800 dark:text-pink-400 ring-pink-500/30",
    purple: "bg-violet-500/15 text-violet-800 dark:text-violet-400 ring-violet-500/30",
    red: "bg-red-500/15 text-red-800 dark:text-red-400 ring-red-500/30",
};

export const LABEL_DOT_CLASS: Record<LabelColor, string> = {
    amber: "bg-amber-500",
    blue: "bg-sky-500",
    cyan: "bg-cyan-500",
    gray: "bg-muted-foreground",
    green: "bg-emerald-500",
    orange: "bg-orange-500",
    pink: "bg-pink-500",
    purple: "bg-violet-500",
    red: "bg-red-500",
};

/** Matches `#rgb` or `#rrggbb`. Custom label colors are stored as hex. */
const HEX_COLOR_PATTERN = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

type ColorRender = { className?: string; style?: CSSProperties };

type LabelColorInput = Pick<ProjectLabel, "color" | "customColor">;

/** Chip/badge styling — translucent fill + ring derived from the hex when custom. */
export function getLabelChipProperties(label: LabelColorInput): ColorRender {
    if (label.customColor) {
        const hex = label.customColor;
        return {
            style: {
                backgroundColor: `${hex}26`,
                boxShadow: `inset 0 0 0 1px ${hex}4d`,
                color: hex,
            },
        };
    }
    return { className: LABEL_COLOR_CLASS[label.color] };
}

/** Dot swatch styling — inline color when custom, preset class otherwise. */
export function getLabelDotProperties(label: LabelColorInput): ColorRender {
    if (label.customColor) {
        return { style: { backgroundColor: label.customColor } };
    }
    return { className: LABEL_DOT_CLASS[label.color] };
}

export function isValidHexColor(value: string): boolean {
    return HEX_COLOR_PATTERN.test(value.trim());
}
