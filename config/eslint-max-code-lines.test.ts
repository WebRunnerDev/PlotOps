import { RuleTester } from "eslint";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { MAX_CODE_LINES, maxCodeLines } from "./eslint-max-code-lines.ts";
import ceilings from "./file-size-ceilings.json" with { type: "json" };

RuleTester.describe = describe;
RuleTester.it = it;

// RuleTester runs the rule with `context.cwd` = `process.cwd()`.
const cwd = process.cwd();
const filename = path.join(cwd, "src", "big.ts");
const tester = new RuleTester();

const max = 3;
const slack = 1;

/** `count` statements, one per line. */
function codeLines(count: number): string {
    return Array.from(
        { length: count },
        (_, index) => `const v${index} = ${index};`
    ).join("\n");
}

function options(ceilings: Record<string, number> = {}) {
    return [{ ceilings, max, slack }];
}

tester.run("max-code-lines", maxCodeLines, {
    invalid: [
        {
            code: codeLines(4),
            errors: [{ messageId: "tooLong" }],
            filename,
            name: "a file without a ceiling over max",
            options: options(),
        },
        {
            code: codeLines(6),
            errors: [{ messageId: "overCeiling" }],
            filename,
            name: "a file over its ceiling",
            options: options({ "src/big.ts": 5 }),
        },
        {
            code: codeLines(4),
            errors: [{ messageId: "lowerCeiling" }],
            filename,
            name: "a file more than slack under its ceiling",
            options: options({ "src/big.ts": 6 }),
        },
        {
            code: codeLines(3),
            errors: [{ messageId: "dropCeiling" }],
            filename,
            name: "a file with a ceiling back at max",
            options: options({ "src/big.ts": 6 }),
        },
        {
            code: "const s = `a\nb\nc\nd`;",
            errors: [{ messageId: "tooLong" }],
            filename,
            name: "each line of a multi-line template literal counts",
            options: options(),
        },
    ],
    valid: [
        {
            code: codeLines(3),
            filename,
            name: "a file at max",
            options: options(),
        },
        {
            code: `${codeLines(3)}\n\n// a comment\n/* a block\n   comment */\n`,
            filename,
            name: "blank and comment-only lines don't count",
            options: options(),
        },
        {
            code: codeLines(5),
            filename,
            name: "a file at its ceiling",
            options: options({ "src/big.ts": 5 }),
        },
        {
            code: codeLines(5),
            filename,
            name: "a file within slack under its ceiling",
            options: options({ "src/big.ts": 6 }),
        },
        {
            code: codeLines(6),
            filename: path.join(cwd, "src", "other.ts"),
            name: "another file's ceiling does not apply",
            options: [{ ceilings: { "src/big.ts": 6 }, max: 6, slack }],
        },
    ],
});

describe("file-size-ceilings.json", () => {
    it.each(Object.entries(ceilings))(
        "%s still exists and its ceiling is over max",
        (file, ceiling) => {
            expect(
                existsSync(path.resolve(import.meta.dirname, "..", file))
            ).toBe(true);
            expect(ceiling).toBeGreaterThan(MAX_CODE_LINES);
        }
    );
});
