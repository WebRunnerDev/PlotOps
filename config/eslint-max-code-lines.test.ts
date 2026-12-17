import { RuleTester } from "eslint";
import { existsSync } from "node:fs";
import path from "node:path";
import { parser } from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { MAX_CODE_LINES, maxCodeLines } from "./eslint-max-code-lines.ts";
import ceilings from "./file-size-ceilings.json" with { type: "json" };

RuleTester.describe = describe;
RuleTester.it = it;

// The rule keys ceilings by the repo root, whatever directory ESLint runs from.
const root = path.resolve(import.meta.dirname, "..");
const filename = path.join(root, "src", "big.ts");
const tester = new RuleTester();
const jsxTester = new RuleTester({
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const jsxFilename = path.join(root, "src", "big.tsx");

const max = 3;

/** `count` statements, one per line. */
function codeLines(count: number): string {
    return Array.from(
        { length: count },
        (_, index) => `const v${index} = ${index};`
    ).join("\n");
}

function options(ceilings: Record<string, number> = {}) {
    return [{ ceilings, max }];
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
            name: "a file one line under its ceiling",
            options: options({ "src/big.ts": 5 }),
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
            code: codeLines(6),
            filename: path.join(root, "src", "other.ts"),
            name: "another file's ceiling does not apply",
            options: [{ ceilings: { "src/big.ts": 6 }, max: 6 }],
        },
    ],
});

jsxTester.run("max-code-lines in JSX", maxCodeLines, {
    invalid: [
        {
            code: "const a = (\n    <div>\n        <p />\n    </div>\n);",
            errors: [{ messageId: "tooLong" }],
            filename: jsxFilename,
            name: "JSX tags count one line each",
            options: [{ ceilings: {}, max: 4 }],
        },
        {
            code: "const a = (\n    <div>\n        {/* a */} <p />\n    </div>\n);",
            errors: [{ messageId: "tooLong" }],
            filename: jsxFilename,
            name: "a line with a JSX comment and a tag counts",
            options: [{ ceilings: {}, max: 4 }],
        },
        {
            code: "const a = (\n    <div>\n        text\n    </div>\n);",
            errors: [{ messageId: "tooLong" }],
            filename: jsxFilename,
            name: "a line of JSX text counts",
            options: [{ ceilings: {}, max: 4 }],
        },
    ],
    valid: [
        {
            code: "const a = (\n    <div>\n\n        <p />\n\n    </div>\n);",
            filename: jsxFilename,
            name: "blank lines between JSX children don't count",
            options: [{ ceilings: {}, max: 5 }],
        },
        {
            code: "const a = (\n    <div>\n        {/* a comment */}\n        <p />\n    </div>\n);",
            filename: jsxFilename,
            name: "a JSX comment on its own line doesn't count",
            options: [{ ceilings: {}, max: 5 }],
        },
        {
            code: "const a = (\n    <div>\n        {/*\n            a block\n        */}\n        <p />\n    </div>\n);",
            filename: jsxFilename,
            name: "a JSX comment over several lines doesn't count",
            options: [{ ceilings: {}, max: 5 }],
        },
        {
            code: "const a = (\n    <p>\n        one\n\n        two\n    </p>\n);",
            filename: jsxFilename,
            name: "a blank line inside JSX text doesn't count",
            options: [{ ceilings: {}, max: 6 }],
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
