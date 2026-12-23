// Rule: RU plural forms of one key (`_one`, `_few`, `_many`, `_other`) differ
// only in the counted words right after the number: the noun, or adjective +
// noun («1 архивной задаче / 5 архивных задачах»). Everything else is the same
// text in every form and reads right at 1, 21 and 5. A sentence where anything
// else would have to agree with the number (a verb, a pronoun, «все» at 1) is
// one RU string with the number after a label, with no RU plural keys (EN keeps
// `_one`/`_other`): «Задач с этой меткой: {{count}}. При удалении метка будет
// снята со всех.» The "words the RU forms of … alike" test enforces it.
// The same holds for a number in any variable, not only `count`: a word
// right after it is the counted word of a plural that number picks («8
// баллов»), else the number goes after a label («Баллы 8/13»).
// A string around a list (`{{names}}`, `{{repositories}}`) is a count too:
// the caller passes `count`, so it reads right for one item («These
// people…» with one name was a bug).
//
// Rule: keys of one block share their suffix's meaning. Next to `loadFailed`
// and `moveFailed`, a request that failed is `<what>Failed`
// (`teamFullFailed`), not `failed<What>` or `<what>Error`; a key that already
// uses the suffix for something else is renamed with it.
//
// Rule: a thing the UI already names (a column, field, button or page) is
// named in other copy through the same key (`board:columns.inProgress`), not
// a second string: two strings drift, and one screen then names it two ways.
//
// Rule: EN copy writes a CONTEXT.md term as CONTEXT.md does, capitalised:
// Task, Sprint, Backlog, Epic, Board ("to a Sprint, the Backlog or an Epic",
// not "to a sprint"). RU copy writes them in lower case («спринт»,
// «задача»). No test checks it: older EN copy says "task" or "sprint" in
// some 350 strings, which a check would have to list as exceptions.
//
// Rule: a guard that derives its expectations from another source lists the
// shapes it parses and fails on any input it cannot classify, instead of
// skipping it. Here: the plural shapes `cutAtNumber` lists.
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
type Language = Parameters<typeof localeTranslator>[0];
type PluralGroup = { keys: string[]; values: string[] };

const PLURAL_SUFFIX = /_(?:zero|one|two|few|many|other)$/;
const VARIABLE = /\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g;
/** "task(s)", "задач(и)": a plural spelled out instead of picked by count. */
const HEDGED_PLURAL = /\p{L}\((?:s|es|и|ы)\)/u;
/** "Восстановлено задач: {{count}}": a label before the count fits any number. */
const LABELLED_COUNT = /[:—]\s*\{\{count\}\}/;
/** A variable and the word right after it: `{{points}} pts`, `{{key}} создана`. */
const VARIABLE_BEFORE_WORD = /\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}\s+(\p{L}+)/gu;
/**
 * Words that read right after any number, compared in lower case: «2 из 5»,
 * «1 в архиве», «3 без оценки», and an abbreviation, which does not change:
 * «5 PR».
 */
const ANY_NUMBER_WORDS = new Set(["pr", "без", "в", "из"]);
/** "8 pts", "3/8 SP": story points in English; RU says «балл». */
const ENGLISH_POINTS = /\b(?:pts?|SP)\b/i;
/** Variables the UI fills with a number of things, which a word after them must agree with. */
const NUMBER_VARIABLES = new Set([
    "actual",
    "archived",
    "backlog",
    "count",
    "done",
    "drafts",
    "page",
    "sample",
    "shown",
    "total",
    "unestimated",
    "value",
]);
/**
 * Variables a word after them need not agree with: a name (of a person, or
 * the field of a List condition), a Task key, a PR number (`PR #{{number}}`),
 * or `cap`, a limit fixed in code whose RU words are written for its value
 * («уже {{cap}} проектов» with a cap of 10).
 */
const NOT_A_COUNT_VARIABLES = new Set([
    "cap",
    "field",
    "key",
    "keys",
    "login",
    "name",
    "number",
    "owner",
    "provider",
    "repo",
    "repository",
    "sha",
]);
/** `{{count}}`, also with a format: `{{count, number}}`. */
const COUNT = /\{\{\s*count\s*(?:,[^}]*)?\}\}/;
/** `{{value}} дня`: a formatted count passed in its own variable. */
const LEADING_PLACEHOLDER = /^\{\{[^}]+\}\}/;
const ANY_PLACEHOLDER = /\{\{[^}]+\}\}/;
/** The run of words a text starts with, up to the first punctuation mark. */
const LEADING_WORDS = /^\s*([\p{L}-]+(?:\s+[\p{L}-]+)*)/u;
const ADJECTIVE_ENDING =
    /(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ых|их|ым|им|ыми|ими|ую|юю|ого|его|ому|ему)$/u;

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

/**
 * A RU plural form cut at its number: the text before the first number, then
 * the text after each. Shapes, the same in every form of a base:
 * - `same`: every form is the same text («Удалено задач: {{done}} из
 *   {{total}}»), so nothing is cut;
 * - `count`: every form says `{{count}}`;
 * - `leading`: no `{{count}}`, each form starts with the formatted count in
 *   its own variable (`{{value}} дня`);
 * - `outside`: no variables, the UI shows the number before the string
 *   (`дня просрочки`), so the counted word leads it.
 * Undefined for anything else, which the test reports instead of skipping.
 */
function cutAtNumber(forms: string[]): string[][] | undefined {
    if (new Set(forms).size === 1) return forms.map((form) => [form]);
    if (forms.every((form) => COUNT.test(form))) {
        return forms.map((form) => form.split(COUNT));
    }
    if (forms.some((form) => COUNT.test(form))) return undefined;
    if (forms.every((form) => LEADING_PLACEHOLDER.test(form))) {
        return forms.map((form) => ["", form.replace(LEADING_PLACEHOLDER, "")]);
    }
    if (forms.every((form) => !ANY_PLACEHOLDER.test(form))) {
        return forms.map((form) => ["", form]);
    }
    return undefined;
}

/**
 * The EN key a RU key translates: the same key, else EN `_other` for
 * `_few`/`_many`/`_other` (EN `_one` may drop the count: "Create Project"),
 * else the plain key when only RU is plural.
 */
function enCounterpart(
    ruKey: string,
    en: Map<string, string[]>
): string | undefined {
    const base = pluralBase(ruKey);
    const candidates = ruKey.endsWith("_one")
        ? [ruKey, base]
        : [ruKey, `${base}_other`, base];
    return candidates.find((key) => en.has(key));
}

function isPlural(group: PluralGroup): boolean {
    return group.keys.some((key) => PLURAL_SUFFIX.test(key));
}

function leadingWords(text: string): string[] {
    return LEADING_WORDS.exec(text)?.[1]?.split(/\s+/) ?? [];
}

/** Plural bases missing a form the language needs, as `ns:base_form`. */
function missingForms(lng: Language): string[] {
    const forms = pluralForms(lng);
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

/**
 * RU strings with a number right before a word that does not agree with it,
 * as `ns:key {{variable}} word`. A plural form may lead with its own number:
 * `{{count}}`, or the formatted count in its own variable (`{{value}} дня`)
 * when the form has no `{{count}}`; the "words the RU forms of … alike" test
 * checks those. A variable of neither list is reported, not skipped.
 */
function numbersDisagreeingWithWord(): string[] {
    return namespaces.flatMap((ns) =>
        [...strings(resources.ru[ns])].flatMap(([key, values]) =>
            values.flatMap((value) =>
                [...value.matchAll(VARIABLE_BEFORE_WORD)].flatMap((match) => {
                    const [, name = "", word = ""] = match;
                    if (NOT_A_COUNT_VARIABLES.has(name)) return [];
                    if (!NUMBER_VARIABLES.has(name)) {
                        return [`${ns}:${key} {{${name}}} is in neither list`];
                    }
                    if (ANY_NUMBER_WORDS.has(word.toLowerCase())) return [];
                    const pluralNumber =
                        PLURAL_SUFFIX.test(key) &&
                        (name === "count" ||
                            (match.index === 0 && !COUNT.test(value)));
                    return pluralNumber
                        ? []
                        : [`${ns}:${key} {{${name}}} ${word}`];
                })
            )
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

/** The plural suffixes i18next picks from for `lng`: `_one`, `_few`, … */
function pluralForms(lng: Language): string[] {
    return new Intl.PluralRules(lng)
        .resolvedOptions()
        .pluralCategories.map((category) => `_${category}`);
}

/**
 * Each RU plural base with its forms, as `ns:base`. `_zero` is left out:
 * i18next picks it for 0 before the plural rules, so it is a sentence of its
 * own («Ни у одной задачи нет…») rather than a form of the counted word.
 */
function ruPlurals(): [string, string[]][] {
    return namespaces.flatMap((ns) => {
        const groups = new Map<string, string[]>();
        for (const [key, values] of strings(resources.ru[ns])) {
            if (!PLURAL_SUFFIX.test(key) || key.endsWith("_zero")) continue;
            const base = pluralBase(key);
            groups.set(base, [...(groups.get(base) ?? []), ...values]);
        }
        return [...groups].map(([base, forms]): [string, string[]] => [
            `${ns}:${base}`,
            forms,
        ]);
    });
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
        for (const [, name] of value.matchAll(VARIABLE)) {
            if (name) names.add(name);
        }
    }
    return [...names].toSorted().join(", ");
}

/**
 * Each RU form of a plural base with the counted words after its number
 * replaced by `#`, so that the rest can be compared; undefined when the
 * forms fit no shape of `cutAtNumber`, or say the number a different number
 * of times.
 *
 * The counted words are the noun right after the number, with any
 * adjectives before it: «{{count}} задачи», «{{count}} архивной задаче»,
 * «{{count}} последних завершённых спринтов». A word counts as an adjective
 * only if it has an adjective ending in every form; a noun has one in some
 * forms at most (комментарий / комментария, значение / значения). So the
 * word after a noun, such as the verb in «задача будет / задачи будут», is
 * never taken for a counted word, and a differing verb or pronoun fails.
 */
function withoutCountedWords(forms: string[]): string[] | undefined {
    const cut = cutAtNumber(forms);
    const first = cut?.[0];
    if (!cut || !first || new Set(cut.map((parts) => parts.length)).size > 1) {
        return undefined;
    }
    const countedAt = first.map((_, index) => {
        const adjectives = Math.min(
            ...cut.map((parts) => {
                const words = leadingWords(parts[index] ?? "");
                const noun = words.findIndex(
                    (word) => !ADJECTIVE_ENDING.test(word)
                );
                return noun === -1 ? words.length : noun;
            })
        );
        return adjectives + 1;
    });
    return cut.map((parts) =>
        parts
            .map((part, index) => {
                if (index === 0) return part;
                const words = Math.min(
                    countedAt[index] ?? 0,
                    leadingWords(part).length
                );
                if (words === 0) return part;
                const counted = new RegExp(
                    String.raw`^(\s*)[\p{L}-]+(?:\s+[\p{L}-]+){${words - 1}}`,
                    "u"
                );
                return part.replace(counted, "$1#");
            })
            .join("{{n}}")
    );
}

/** The Sprint's work done as the Sprints page shows it, nothing done yet. */
function workDoneValue(
    ru: ReturnType<typeof localeTranslator>,
    scope: number,
    unitKey: string
): string {
    return ru("sprintsPage.workDoneValue", {
        done: 0,
        scope,
        unit: ru(unitKey, { count: scope }),
    });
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
        expect(missingForms("ru")).toEqual([]);
    });

    it("gives every EN plural the _one and _other forms", () => {
        expect(missingForms("en")).toEqual([]);
    });

    it("uses the same {{variables}} in each RU form as in its EN form", () => {
        const mismatches = namespaces.flatMap((ns) => {
            const en = strings(resources.en[ns]);
            return [...strings(resources.ru[ns])].flatMap(([key, ru]) => {
                const enKey = enCounterpart(key, en);
                if (!enKey) return [];
                const enValues = en.get(enKey) ?? [];
                // RU `_one` also says 21, 31, …, so it names the count even
                // where EN `_one` ("its reply") leaves it out.
                const ruOneCount =
                    key.endsWith("_one") &&
                    ru.some((value) => value.includes("{{count}}"));
                const enVariables = variables(
                    ruOneCount ? [...enValues, "{{count}}"] : enValues
                );
                const ruVariables = variables(ru);
                return enVariables === ruVariables
                    ? []
                    : [`${ns}:${key} EN {${enVariables}} RU {${ruVariables}}`];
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

    it("has no RU number before a word but in the plural forms it picks", () => {
        expect(numbersDisagreeingWithWord()).toEqual([]);
    });

    it("names story points in RU as «балл», not pts or SP", () => {
        const english = namespaces.flatMap((ns) =>
            [...strings(resources.ru[ns])]
                .filter(([, values]) =>
                    values.some((v) => ENGLISH_POINTS.test(v))
                )
                .map(([key]) => `${ns}:${key}`)
        );
        expect(english).toEqual([]);
    });

    it.each(ruPlurals())(
        "words the RU forms of %s alike but for the counted words",
        (_base, forms) => {
            const texts = withoutCountedWords(forms);
            expect(texts, "forms of no known shape").toBeDefined();
            expect(new Set(texts)).toEqual(new Set([texts?.[0]]));
        }
    );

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

    it("selects all matching Tasks in the same words at 21 as at 22", () => {
        expect(ru("sprints.selectAllMatching", { count: 21 })).toBe(
            "Выбрать все 21 задачу в этой секции"
        );
        expect(ru("sprints.selectAllMatching", { count: 22 })).toBe(
            "Выбрать все 22 задачи в этой секции"
        );
    });

    it("renders the one RU string of a labelled count at 21", () => {
        expect(ru("sprintsPage.daysLeft", { count: 21 })).toBe(
            "Осталось дней: 21"
        );
    });

    it("agrees the word for story points with the estimate", () => {
        expect(ru("estimate.points", { count: 1 })).toBe("1 балл");
        expect(ru("estimate.points", { count: 2 })).toBe("2 балла");
        expect(ru("estimate.points", { count: 8 })).toBe("8 баллов");
        expect(ru("sprints.reportPointsValue", { count: 13 })).toBe(
            "13 баллов"
        );
        expect(ru("sprints.reportPointsValue", { count: 0.5 })).toBe(
            "0.5 балла"
        );
    });

    it("agrees the velocity with its value, also a fraction", () => {
        expect(ru("sprints.insightsVelocityPoints", { count: 1 })).toBe(
            "1 балл / спринт"
        );
        expect(ru("sprints.insightsVelocityPoints", { count: 7.5 })).toBe(
            "7.5 балла / спринт"
        );
        expect(ru("sprints.insightsVelocityCount", { count: 1 })).toBe(
            "1 задача / спринт"
        );
        expect(ru("sprints.insightsVelocityCount", { count: 5 })).toBe(
            "5 задач / спринт"
        );
    });

    it("agrees the unit after «из» with the Sprint scope", () => {
        expect(workDoneValue(ru, 1, "sprints.unitTasks")).toBe("0 из 1 задачи");
        expect(workDoneValue(ru, 5, "sprints.unitTasks")).toBe("0 из 5 задач");
        expect(workDoneValue(ru, 21, "sprints.unitPoints")).toBe(
            "0 из 21 балла"
        );
        expect(workDoneValue(ru, 8, "sprints.unitPoints")).toBe(
            "0 из 8 баллов"
        );
        expect(workDoneValue(ru, 2.5, "sprints.unitPoints")).toBe(
            "0 из 2.5 балла"
        );
    });

    it("sizes a Sprint in points and Tasks, each agreed", () => {
        expect(
            ru("sprints.sizeWithPoints", {
                count: 3,
                pointsText: ru("sprints.reportPointsValue", { count: 8 }),
            })
        ).toBe("8 баллов · 3 задачи");
        expect(
            ru("sprints.insightsSubtitleSampled", { count: 21, sample: 4 })
        ).toBe("4 из последних 21 завершённого спринта");
    });
});
