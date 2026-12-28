/**
 * PR gate: a new migration that can lose data or break the code still running
 * against the old schema needs a person's yes, the `destructive-ok` label on
 * the PR. The migrate check runs on an empty database, where such a statement
 * always succeeds.
 *
 *   node scripts/migration-destructive-check.ts <base-ref> [--allow]
 *
 * Reported: DROP of a table, column, type, schema, view, sequence or domain;
 * RENAME; TRUNCATE; a column's TYPE; DROP FUNCTION unless the same file creates
 * a function of that name again (the usual way to change its arguments).
 * Not reported: policies, triggers, indexes, constraints and defaults, which
 * migrations replace all the time and which hold no data.
 *
 * A reader of text, not a parser: comments, strings and function bodies are
 * blanked first (a body runs later), `do` blocks are read, and SQL built with
 * `execute format(…)` is not seen.
 *
 * Rule: SQL writes one thing in several ways (quoted names, optional words,
 * lists, nested comments). A pattern added or changed here gets a test case per
 * spelling, for what it must report and for the nearest thing it must not.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
    listMigrations,
    MIGRATIONS_DIR,
    type Report,
} from "./migration-order-check.ts";

type Statement = { line: number; text: string };

/** In order: comments (one nested level), names, strings, dollar quotes. */
const NOT_CODE =
    /--[^\n]*|\/\*(?:\/\*(?:(?!\*\/)[\s\S])*\*\/|(?!\*\/|\/\*)[\s\S])*\*\/|("[^"]*")|\be'(?:[^'\\]|\\[\s\S]|'')*'|'(?:[^']|'')*'|(\bdo\s+(?:language\s+\w+\s+)?)?(\$\w*\$)([\s\S]*?)\3/gi;

const DROP_OBJECT =
    /^drop\s+(?:table|schema|type|view|materialized\s+view|sequence|domain|foreign\s+table)\b/i;
const DROP_FUNCTION =
    /^drop\s+(?:function|procedure|routine)\s+(?:if\s+exists\s+)?/i;
/** `drop` as an action of ALTER TABLE; the column word is optional in SQL. */
const DROP_COLUMN = /(?:^alter\s+table\s[^,]*?|,)\s*\bdrop\s+(?!constraint\b)/i;
const ALTER_COLUMN_DROP =
    /\balter\s+(?:column\s+)?[\w"]+\s+drop\s+(?:default|not\s+null|identity|expression)\b/gi;
const RENAME = /^alter\s[\s\S]*\brename\s+(?!constraint\b)/i;
const COLUMN_TYPE =
    /\balter\s+(?:column\s+)?(?!column\b)[\w"]+\s+(?:set\s+data\s+)?type\b/i;
const TYPE_ATTRIBUTE = /^alter\s+type\s[\s\S]*\b(?:drop|alter)\s+attribute\b/i;
/** Objects whose rename or drop loses nothing. */
const HARMLESS_ALTER = /^alter\s+(?:policy|trigger|index)\b/i;

export function checkDestructive(
    files: Array<{ name: string; sql: string }>,
    allowed: boolean
): Report {
    if (files.length === 0) return { lines: ["No new migrations."], ok: true };

    const lines: string[] = [];
    let ok = true;
    for (const { name, sql } of files) {
        const found = destructiveStatements(sql);
        if (found.length === 0) lines.push(`ok    ${name}`);
        for (const { line, text } of found) {
            if (!allowed) ok = false;
            lines.push(
                `${allowed ? "allow" : "FAIL "} ${name}:${line}  ${text}`
            );
        }
    }
    return { lines, ok };
}

/** Destructive statements of one migration, with their line in the file. */
export function destructiveStatements(sql: string): Statement[] {
    const code = blankNotCode(sql);
    const found: Statement[] = [];
    let offset = 0;
    for (const part of code.split(";")) {
        // In a `do` block a statement follows a keyword, not only a `;`.
        const lead =
            /^(?:[\s\S]*\b(?:begin|then|else|loop)\b)?\s*/i.exec(part)?.[0]
                .length ?? 0;
        const text = part.slice(lead).replaceAll(/\s+/g, " ").trim();
        if (isDestructive(text, code)) {
            found.push({
                line: code.slice(0, offset + lead).split("\n").length,
                text,
            });
        }
        offset += part.length + 1;
    }
    return found;
}

/**
 * Spaces instead of comments, strings and bodies; line breaks stay. A quoted
 * name stays too, its odd characters as `_`, so that it reads as one word.
 */
function blankNotCode(sql: string): string {
    return sql.replaceAll(
        NOT_CODE,
        (
            match: string,
            name?: string,
            doWord?: string,
            tag?: string,
            body?: string
        ) => {
            if (name) return `"${name.slice(1, -1).replaceAll(/\W/g, "_")}"`;
            if (doWord && tag && body !== undefined) {
                const blankTag = " ".repeat(tag.length);
                return `${doWord.replaceAll(/\S/g, " ")}${blankTag}${blankNotCode(body)}${blankTag}`;
            }
            return match.replaceAll(/[^\n]/g, " ");
        }
    );
}

/** Names in a DROP FUNCTION list, without their argument types. */
function droppedFunctions(statement: string): string[] {
    return statement
        .replace(DROP_FUNCTION, "")
        .replaceAll(/\((?:[^()]|\([^()]*\))*\)/g, "")
        .split(",")
        .map((name) => name.trim().split(" ")[0] ?? "");
}

function isDestructive(statement: string, code: string): boolean {
    if (DROP_FUNCTION.test(statement)) {
        return droppedFunctions(statement).some(
            (name) =>
                !new RegExp(
                    String.raw`\bcreate\s+(?:or\s+replace\s+)?(?:function|procedure)\s+${name.replaceAll(".", String.raw`\.`)}\s*\(`,
                    "i"
                ).test(code)
        );
    }
    if (DROP_OBJECT.test(statement) || /^truncate\b/i.test(statement)) {
        return true;
    }
    if (!/^alter\b/i.test(statement) || HARMLESS_ALTER.test(statement)) {
        return false;
    }
    return (
        RENAME.test(statement) ||
        COLUMN_TYPE.test(statement) ||
        TYPE_ATTRIBUTE.test(statement) ||
        DROP_COLUMN.test(statement.replaceAll(ALTER_COLUMN_DROP, ""))
    );
}

function main() {
    const baseReference = process.argv[2];
    if (!baseReference) throw new Error("Pass the base ref, e.g. origin/dev.");

    const base = new Set(listMigrations(baseReference));
    const report = checkDestructive(
        listMigrations("HEAD")
            .filter((name) => !base.has(name))
            .map((name) => ({
                name,
                sql: execFileSync(
                    "git",
                    ["show", `HEAD:${MIGRATIONS_DIR}/${name}`],
                    { encoding: "utf8" }
                ),
            })),
        process.argv.includes("--allow")
    );
    for (const line of report.lines) console.log(line);
    if (!report.ok) {
        console.error(
            "\nThese can lose data or break the app version still running. Split the change (add, move the code, drop later), or, if it is safe now, put the `destructive-ok` label on the PR."
        );
        process.exitCode = 1;
    }
}

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        main();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
