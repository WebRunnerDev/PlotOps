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
        channel <= 0.040_45
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4
    ) as Rgb;
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function oklchToRgb(lightness: number, chroma: number, hue: number): Rgb {
    const angle = (hue * Math.PI) / 180;
    const a = chroma * Math.cos(angle);
    const b = chroma * Math.sin(angle);
    const l = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
    const m = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
    const s = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
    return [
        4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
        -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
        -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
    ].map((channel) => {
        const linear = Math.min(1, Math.max(0, channel));
        return linear <= 0.003_130_8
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

/**
 * Without Low Priority: it is `muted-foreground`, a token below AA in the
 * light theme by itself, which has its own ticket.
 */
const STATUS_TEXT: Array<[string, string]> = [
    ["Priority High", PRIORITY_CLASS.high],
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
