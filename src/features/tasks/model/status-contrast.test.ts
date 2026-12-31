import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import {
    getLabelChipProperties,
    LABEL_COLORS,
} from "@/features/labels/model/constants";

import { OVERDUE_CLASS, PR_STATE_CLASS, PRIORITY_CLASS } from "./constants";

/**
 * WCAG AA for the small status text of a Board card, from the classes
 * themselves: Tailwind's palette and the theme tokens of `index.css`, on the
 * card at rest and hovered (`hover:bg-muted/80` over the column).
 */
const AA_SMALL_TEXT = 4.5;

type Rgb = [number, number, number];
type Theme = "dark" | "light";

const palette = readFileSync(
    createRequire(import.meta.url).resolve("tailwindcss/theme.css"),
    "utf8"
);
const styles = readFileSync("src/app/styles/index.css", "utf8");

const TOKENS: Record<Theme, string> = {
    dark: /^\.dark \{(.*?)^\}/ms.exec(styles)?.[1] ?? "",
    light: /^:root \{(.*?)^\}/ms.exec(styles)?.[1] ?? "",
};

function blend(top: Rgb, alpha: number, below: Rgb): Rgb {
    return top.map(
        (channel, index) => channel * alpha + below[index]! * (1 - alpha)
    ) as Rgb;
}

/** `emerald-800`, `foreground/80`: the colour and its opacity. */
function color(name: string, theme: Theme): { alpha: number; rgb: Rgb } {
    const [base = "", percent = "100"] = name.split("/");
    const alpha = Number(percent) / 100;
    const hex = new RegExp(String.raw`--${base}: #([\da-f]{6});`).exec(
        TOKENS[theme]
    );
    if (hex) {
        const value = Number.parseInt(hex[1]!, 16);
        const rgb = [value >> 16, (value >> 8) & 255, value & 255];
        return { alpha, rgb: rgb.map((channel) => channel / 255) as Rgb };
    }
    const oklch = new RegExp(
        String.raw`--color-${base}: oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)`
    ).exec(palette);
    if (!oklch) throw new Error(`No colour ${base}`);
    return {
        alpha,
        rgb: oklchToRgb(
            Number(oklch[1]) / 100,
            Number(oklch[2]),
            Number(oklch[3])
        ),
    };
}

/** The lowest contrast of `className` on the card, at rest and hovered. */
function contrast(className: string, theme: Theme): number {
    const page = color("background", theme).rgb;
    const column = blend(color("card", theme).rgb, 0.5, page);
    const hovered = blend(color("muted", theme).rgb, 0.8, column);
    const text = color(utility(className, "text", theme)!, theme);
    const fillName = utility(className, "bg", theme);
    return Math.min(
        ...[page, hovered].map((surface) => {
            const fill = fillName ? color(fillName, theme) : undefined;
            const below = fill ? blend(fill.rgb, fill.alpha, surface) : surface;
            return ratio(blend(text.rgb, text.alpha, below), below);
        })
    );
}

function luminance(rgb: Rgb): number {
    const [red, green, blue] = rgb.map((channel) =>
        channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4
    ) as Rgb;
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function oklchToRgb(lightness: number, chroma: number, hue: number): Rgb {
    const angle = (hue * Math.PI) / 180;
    const a = chroma * Math.cos(angle);
    const b = chroma * Math.sin(angle);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((channel) => {
        const linear = Math.min(1, Math.max(0, channel));
        return linear <= 0.0031308
            ? 12.92 * linear
            : 1.055 * linear ** (1 / 2.4) - 0.055;
    }) as Rgb;
}

function ratio(first: Rgb, second: Rgb): number {
    const [darker = 0, lighter = 0] = [
        luminance(first),
        luminance(second),
    ].toSorted((a, b) => a - b);
    return (lighter + 0.05) / (darker + 0.05);
}

/** The colour a `text-` or `bg-` utility sets in `theme`. */
function utility(
    className: string,
    kind: "bg" | "text",
    theme: Theme
): string | undefined {
    const names = className.split(" ");
    const plain = names.find((name) => name.startsWith(`${kind}-`));
    const dark = names.find((name) => name.startsWith(`dark:${kind}-`));
    const chosen = theme === "dark" ? (dark ?? plain) : plain;
    return chosen?.slice(chosen.indexOf(`${kind}-`) + kind.length + 1);
}

const STATUS_TEXT: Array<[string, string]> = [
    ["Priority High", PRIORITY_CLASS.high],
    ["Priority Low", PRIORITY_CLASS.low],
    ["Priority Medium", PRIORITY_CLASS.medium],
    ["Priority Urgent", PRIORITY_CLASS.urgent],
    ["closed PR", PR_STATE_CLASS.closed],
    ["merged PR", PR_STATE_CLASS.merged],
    ["open PR", PR_STATE_CLASS.open],
    ["overdue Deadline", OVERDUE_CLASS],
    ...LABEL_COLORS.map((name): [string, string] => [
        `${name} Label`,
        getLabelChipProperties({ color: name }).className ?? "",
    ]),
];

describe.each<Theme>(["light", "dark"])("status text, %s theme", (theme) => {
    it.each(STATUS_TEXT)("%s has 4.5:1 on a card", (_name, className) => {
        expect(contrast(className, theme)).toBeGreaterThanOrEqual(
            AA_SMALL_TEXT
        );
    });
});

/** Text and the fill it sits on, as theme tokens (TASK-270). */
const TOKEN_PAIRS: Array<[string, string]> = [
    ["primary-foreground", "primary"],
    ["accent-foreground", "accent"],
    ["muted-foreground", "background"],
    ["muted-foreground", "card"],
    ["muted-foreground", "muted"],
    ["muted-foreground", "popover"],
    ["muted-foreground", "secondary"],
];

describe.each<Theme>(["light", "dark"])("theme tokens, %s theme", (theme) => {
    it.each(TOKEN_PAIRS)("%s has 4.5:1 on %s", (text, fill) => {
        expect(
            ratio(color(text, theme).rgb, color(fill, theme).rgb)
        ).toBeGreaterThanOrEqual(AA_SMALL_TEXT);
    });
});
