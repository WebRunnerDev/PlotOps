// A ratchet on file size. Agents append to the file they have open, so files
// only grow (TASK-347): new files stay under `max` lines of code, and a file
// already over it has a ceiling in file-size-ceilings.json at its size then.
// A ceiling never goes up; once a split shrinks the file, it comes down.
import type { Rule } from "eslint";

import path from "node:path";

type Loc = { end: { line: number }; start: { line: number } };

type Options = {
    /** Path from the repo root (forward slashes) to the file's ceiling. */
    ceilings: Record<string, number>;
    max: number;
    /** How far under its ceiling a file may sit before the ceiling must drop. */
    slack: number;
};

/** The size a new file stays under; eslint.config.js passes it as `max`. */
export const MAX_CODE_LINES = 600;

const SPLIT_HINT =
    "Split it: pure functions to the feature's lib/, a component section or dialog to its own file in ui/, hooks to model/, a group of MCP tools or webhook handlers to their own module.";

/** Lines holding a token, so blank lines and comment-only lines don't count. */
export function countCodeLines(tokens: readonly { loc: Loc }[]): number {
    const lines = new Set<number>();
    for (const token of tokens) {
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
            .relative(context.cwd, context.filename)
            .split(path.sep)
            .join("/");

        return {
            "Program:exit"() {
                const lines = countCodeLines(context.sourceCode.ast.tokens);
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
                } else if (lines < ceiling - options.slack) {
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
                    slack: { type: "integer" },
                },
                required: ["ceilings", "max", "slack"],
                type: "object",
            },
        ],
        type: "suggestion",
    },
};
