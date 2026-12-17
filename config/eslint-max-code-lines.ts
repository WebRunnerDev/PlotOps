// A ratchet on file size. Agents append to the file they have open, so files
// only grow (TASK-347): a new file has at most `max` lines of code, and a file
// already over it has a ceiling in file-size-ceilings.json at its size then.
// Never raise a ceiling: split the file instead; a raised value shows in the
// PR diff. Once the file shrinks at all, its ceiling comes down to the new size.
import type { AST, Rule } from "eslint";

import path from "node:path";

type Options = {
    /** Path from the repo root (forward slashes) to the file's ceiling. */
    ceilings: Record<string, number>;
    max: number;
};

/** The most lines of code a new file has; eslint.config.js passes it as `max`. */
export const MAX_CODE_LINES = 600;

/** Ceilings are keyed from here, so ESLint run from any directory finds them. */
const ROOT = path.resolve(import.meta.dirname, "..");

const SPLIT_HINT =
    "Split it: pure functions to the feature's lib/, a component section or dialog to its own file in ui/, hooks to model/, a group of MCP tools or webhook handlers to their own module.";

/**
 * Lines holding a token, so blank lines and comment-only lines don't count.
 * JSX text counts only on its non-blank lines, and `skipped` (the braces of
 * a `{/* … *\/}` comment) count on no line.
 */
function countCodeLines(
    tokens: readonly AST.Token[],
    skipped: ReadonlySet<number>
): number {
    const lines = new Set<number>();
    for (const token of tokens) {
        if (skipped.has(token.range[0])) continue;
        if (token.type === "JSXText") {
            for (const [offset, text] of token.value.split("\n").entries()) {
                if (text.trim() !== "")
                    lines.add(token.loc.start.line + offset);
            }
            continue;
        }
        for (
            let line = token.loc.start.line;
            line <= token.loc.end.line;
            line += 1
        ) {
            lines.add(line);
        }
    }
    return lines.size;
}

export const maxCodeLines: Rule.RuleModule = {
    create(context) {
        const [options] = context.options as [Options];
        const file = path
            .relative(ROOT, context.filename)
            .split(path.sep)
            .join("/");
        const { sourceCode } = context;
        const skipped = new Set<number>();

        return {
            'JSXExpressionContainer[expression.type="JSXEmptyExpression"]'(
                node: Rule.Node
            ) {
                for (const brace of [
                    sourceCode.getFirstToken(node),
                    sourceCode.getLastToken(node),
                ]) {
                    if (brace) skipped.add(brace.range[0]);
                }
            },
            "Program:exit"() {
                const lines = countCodeLines(sourceCode.ast.tokens, skipped);
                const ceiling = options.ceilings[file];
                const loc = { column: 0, line: 1 };

                if (ceiling === undefined) {
                    if (lines > options.max) {
                        context.report({
                            data: {
                                hint: SPLIT_HINT,
                                lines: String(lines),
                                max: String(options.max),
                            },
                            loc,
                            messageId: "tooLong",
                        });
                    }
                    return;
                }

                if (lines > ceiling) {
                    context.report({
                        data: {
                            ceiling: String(ceiling),
                            hint: SPLIT_HINT,
                            lines: String(lines),
                        },
                        loc,
                        messageId: "overCeiling",
                    });
                } else if (lines <= options.max) {
                    context.report({
                        data: { file, max: String(options.max) },
                        loc,
                        messageId: "dropCeiling",
                    });
                } else if (lines < ceiling) {
                    context.report({
                        data: { file, lines: String(lines) },
                        loc,
                        messageId: "lowerCeiling",
                    });
                }
            },
        };
    },
    meta: {
        messages: {
            dropCeiling:
                'This file is back under {{max}} lines of code: remove "{{file}}" from config/file-size-ceilings.json.',
            lowerCeiling:
                'This file shrank: set "{{file}}" in config/file-size-ceilings.json to {{lines}}, so it cannot grow back.',
            overCeiling:
                "{{lines}} lines of code, over this file's ceiling of {{ceiling}} (config/file-size-ceilings.json). Don't raise the ceiling. {{hint}}",
            tooLong: "{{lines}} lines of code, over {{max}}. {{hint}}",
        },
        schema: [
            {
                additionalProperties: false,
                properties: {
                    ceilings: {
                        additionalProperties: { type: "integer" },
                        type: "object",
                    },
                    max: { type: "integer" },
                },
                required: ["ceilings", "max"],
                type: "object",
            },
        ],
        type: "suggestion",
    },
};
