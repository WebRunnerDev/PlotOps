import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
    EPIC_COLORS,
    LABEL_COLORS,
    TASK_ESTIMATE_VALUES,
    TASK_LINK_KINDS,
    TASK_PRIORITIES,
} from "./task-values";
import {
    CUSTOM_FIELD_VALUE_MAX_LENGTH,
    TASK_COMMENT_MAX_LENGTH,
    TASK_DESCRIPTION_MAX_LENGTH,
    TASK_TITLE_MAX_LENGTH,
} from "./text-limits";

/*
 * The package repeats by hand what the database checks. The generated types
 * do not carry CHECKs, so these cases read them from the migrations.
 */
const migrationsDirectory = path.join(
    import.meta.dirname,
    "../../../migrations"
);
const migrations = readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith(".sql"))
    .toSorted()
    .map((file) => readFileSync(path.join(migrationsDirectory, file), "utf8"))
    .join("\n")
    .replaceAll(/--.*$/gm, "");

/** The condition of the constraint as the newest migration that sets it left it. */
function checkOf(constraint: string): string {
    const definition = [
        ...migrations.matchAll(
            new RegExp(
                String.raw`constraint\s+"?${constraint}"?\s+check\s*\(`,
                "gi"
            )
        ),
    ].at(-1);
    if (!definition) throw new Error(`No migration sets ${constraint}`);

    const start = definition.index + definition[0].length;
    const dropped = new RegExp(
        String.raw`drop\s+constraint\s+(if\s+exists\s+)?"?${constraint}"?[\s;,]`,
        "i"
    );
    if (dropped.test(migrations.slice(start))) {
        throw new Error(`The newest migration to name ${constraint} drops it`);
    }
    let depth = 1;
    let end = start;
    while (depth > 0 && end < migrations.length) {
        if (migrations[end] === "(") depth += 1;
        if (migrations[end] === ")") depth -= 1;
        end += 1;
    }
    return migrations.slice(start, end - 1);
}

describe("values the database accepts", () => {
    it.each([
        ["tasks_priority_known", TASK_PRIORITIES],
        ["tasks_epic_color_known", EPIC_COLORS],
        ["labels_color_known", LABEL_COLORS],
        ["task_links_kind_check", TASK_LINK_KINDS],
    ])("%s lists the package's values", (constraint, values) => {
        const known = [...checkOf(constraint).matchAll(/'([^']+)'/g)].map(
            ([, value]) => value
        );
        expect(known.toSorted()).toEqual([...values].toSorted());
    });

    it("tasks_estimate_fibonacci_chk lists the package's Estimates", () => {
        const known = checkOf("tasks_estimate_fibonacci_chk").match(/\d+/g);
        expect(known?.map(Number)).toEqual([...TASK_ESTIMATE_VALUES]);
    });
});

describe("lengths the database accepts", () => {
    it.each([
        ["tasks_title_length", TASK_TITLE_MAX_LENGTH],
        ["tasks_description_length", TASK_DESCRIPTION_MAX_LENGTH],
        ["task_comments_body_length", TASK_COMMENT_MAX_LENGTH],
        [
            "task_custom_field_values_value_length",
            CUSTOM_FIELD_VALUE_MAX_LENGTH,
        ],
    ])("%s has the package's maximum", (constraint, maximum) => {
        const known = checkOf(constraint).match(/\d+/g);
        expect(Number(known?.at(-1))).toBe(maximum);
    });
});
