import { describe, expect, it } from "vitest";

import { type Namespace, namespaces, resources } from "./resources";
import { localeTranslator } from "./test-translator";

/**
 * Guards the EN and RU bundles against drifting apart.
 *
 * i18next picks a plural form by suffix (`_one`, `_few`, …) from the
 * language's plural rules: English uses `_one` and `_other`, Russian
 * `_one`, `_few`, `_many` and `_other`. So keys are compared by plural
 * base (the key without its suffix), and only Russian needs `_few`/`_many`.
 */

type Bundle = Record<string, unknown>;
type Language = "en" | "ru";
type PluralGroup = { keys: string[]; values: string[] };

const PLURAL_SUFFIX = /_(?:zero|one|two|few|many|other)$/;
const RU_FORMS = ["_one", "_few", "_many", "_other"];
const EN_FORMS = ["_one", "_other"];
const VARIABLE = /\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g;
/** "task(s)", "задач(и)": a plural spelled out instead of picked by count. */
const HEDGED_PLURAL = /\p{L}\((?:s|es|и|ы)\)/u;
/** "Восстановлено задач: {{count}}": a label before the count fits any number. */
const LABELLED_COUNT = /[:—]\s*\{\{count\}\}/;
/** "Удалить {{count}} задач": the word after a number must agree with it; «из» always does. */
const COUNT_BEFORE_WORD = /\{\{count\}\}\s+(?!из\s)[а-яё]/iu;

/** Each plural base with the strings of all its forms; a plain key is its own base. */
function byBase(lng: Language, ns: Namespace): Map<string, PluralGroup> {
    const out = new Map<string, PluralGroup>();
    for (const [key, values] of strings(resources[lng][ns])) {
        const base = pluralBase(key);
        const group = out.get(base) ?? { keys: [], values: [] };
        group.keys.push(key);
        group.values.push(...values);
        out.set(base, group);
    }
    return out;
}

function isPlural(group: PluralGroup): boolean {
    return group.keys.some((key) => PLURAL_SUFFIX.test(key));
}

/** Plural bases missing a form the language needs, as `ns:base_form`. */
function missingForms(lng: Language, forms: string[]): string[] {
    return namespaces.flatMap((ns) =>
        [...byBase(lng, ns)]
            .filter(([, group]) => isPlural(group))
            .flatMap(([base, { keys }]) =>
                forms
                    .filter((form) => !keys.includes(base + form))
                    .map((form) => `${ns}:${base}${form}`)
            )
    );
}

/** Plural bases of `lng` that the other language lacks, as `ns:base`. */
function onlyIn(lng: Language, other: Language): string[] {
    return namespaces.flatMap((ns) => {
        const otherBases = byBase(other, ns);
        return [...byBase(lng, ns).keys()]
            .filter((base) => !otherBases.has(base))
            .map((base) => `${ns}:${base}`);
    });
}

function pluralBase(key: string): string {
    return key.replace(PLURAL_SUFFIX, "");
}

/** Every translated string, by dotted key. An array is one entry. */
function strings(bundle: Bundle, prefix = ""): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const [key, value] of Object.entries(bundle)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (typeof value === "string") out.set(path, [value]);
        else if (Array.isArray(value)) out.set(path, value.map(String));
        else if (value && typeof value === "object") {
            for (const [k, v] of strings(value as Bundle, path)) out.set(k, v);
        }
    }
    return out;
}

function variables(values: string[]): string {
    const names = new Set<string>();
    for (const value of values) {
        for (const match of value.matchAll(VARIABLE)) names.add(match[1]);
    }
    return [...names].toSorted().join(", ");
}

describe("locales", () => {
    it("has the same namespaces in EN and RU", () => {
        expect(Object.keys(resources.ru).toSorted()).toEqual(
            Object.keys(resources.en).toSorted()
        );
    });

    it("has the same keys in EN and RU, compared by plural base", () => {
        expect({
            onlyInEn: onlyIn("en", "ru"),
            onlyInRu: onlyIn("ru", "en"),
        }).toEqual({ onlyInEn: [], onlyInRu: [] });
    });

    it("gives every RU plural the _one, _few, _many and _other forms", () => {
        expect(missingForms("ru", RU_FORMS)).toEqual([]);
    });

    it("gives every EN plural the _one and _other forms", () => {
        expect(missingForms("en", EN_FORMS)).toEqual([]);
    });

    it("uses the same {{variables}} in EN and RU", () => {
        const mismatches = namespaces.flatMap((ns) => {
            const ru = byBase("ru", ns);
            return [...byBase("en", ns)].flatMap(([base, en]) => {
                const ruGroup = ru.get(base);
                if (!ruGroup) return [];
                const enVariables = variables(en.values);
                const ruVariables = variables(ruGroup.values);
                return enVariables === ruVariables
                    ? []
                    : [`${ns}:${base} EN {${enVariables}} RU {${ruVariables}}`];
            });
        });
        expect(mismatches).toEqual([]);
    });

    it("makes a string plural in both languages, or labels the count", () => {
        const unmatched = namespaces.flatMap((ns) => {
            const ru = byBase("ru", ns);
            return [...byBase("en", ns)].flatMap(([base, en]) => {
                const ruGroup = ru.get(base);
                if (!ruGroup || isPlural(en) === isPlural(ruGroup)) return [];
                const [lng, plain] = isPlural(en)
                    ? (["ru", ruGroup] as const)
                    : (["en", en] as const);
                return plain.values.some((v) => LABELLED_COUNT.test(v))
                    ? []
                    : [`${lng}/${ns}:${base}`];
            });
        });
        expect(unmatched).toEqual([]);
    });

    it("has no RU count before a word outside plural forms", () => {
        const unagreed = namespaces.flatMap((ns) =>
            [...strings(resources.ru[ns])]
                .filter(([key]) => !PLURAL_SUFFIX.test(key))
                .filter(([, values]) =>
                    values.some((v) => COUNT_BEFORE_WORD.test(v))
                )
                .map(([key]) => `${ns}:${key}`)
        );
        expect(unagreed).toEqual([]);
    });

    it("never spells a plural as (s) or (и)", () => {
        const hedged = (["en", "ru"] as const).flatMap((lng) =>
            namespaces.flatMap((ns) =>
                [...strings(resources[lng][ns])]
                    .filter(([, values]) =>
                        values.some((v) => HEDGED_PLURAL.test(v))
                    )
                    .map(([key]) => `${lng}/${ns}:${key}`)
            )
        );
        expect(hedged).toEqual([]);
    });
});

describe("RU plural forms at runtime", () => {
    const ru = localeTranslator("ru", "board");

    it("agrees the word for Tasks with the count", () => {
        expect(ru("selection.dragCount", { count: 1 })).toBe("1 задача");
        expect(ru("selection.dragCount", { count: 3 })).toBe("3 задачи");
        expect(ru("selection.dragCount", { count: 5 })).toBe("5 задач");
        expect(ru("selection.dragCount", { count: 21 })).toBe("21 задача");
    });

    it("agrees the word for story points with the estimate", () => {
        expect(ru("estimate.points", { count: 1 })).toBe("1 очко");
        expect(ru("estimate.points", { count: 2 })).toBe("2 очка");
        expect(ru("estimate.points", { count: 8 })).toBe("8 очков");
        expect(ru("sprints.reportPointsValue", { count: 13 })).toBe("13 очков");
        expect(ru("sprints.reportPointsValue", { count: 0.5 })).toBe(
            "0.5 очка"
        );
    });
});
