import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { ToolResult } from "./tool-io.ts";

import { defineTool, nonBlank, ToolInputError } from "./tool-io.ts";

// The cases below are checked by `npm run typecheck` (tsconfig.test.json):
// each @ts-expect-error fails the typecheck once defineTool lets the handler
// through.
const INPUT = z.strictObject({ title: z.string().optional() });

describe("defineTool", () => {
    it("refuses a handler that needs a field its input lets the caller leave out", () => {
        const tool = defineTool({
            description: "",
            // @ts-expect-error title may be undefined, the handler needs a string
            handler: async (arguments_: {
                title: string;
            }): Promise<ToolResult> => ({
                text: arguments_.title,
            }),
            input: INPUT,
            name: "needs_title",
            readOnly: true,
        });
        expect(tool.name).toBe("needs_title");
    });

    it("refuses a handler that reads a field its input does not give", () => {
        const tool = defineTool({
            description: "",
            // @ts-expect-error the input has no field body
            handler: async (arguments_: {
                body: string;
            }): Promise<ToolResult> => ({
                text: arguments_.body,
            }),
            input: INPUT,
            name: "reads_body",
            readOnly: true,
        });
        expect(tool.name).toBe("reads_body");
    });
});

describe("nonBlank", () => {
    it.each(["", "   "])("refuses %j as missing", (value) => {
        expect(() => nonBlank(value, "title")).toThrow(
            new ToolInputError("title is required")
        );
    });

    it("returns the text trimmed", () => {
        expect(nonBlank("  Hi ", "title")).toBe("Hi");
    });
});
