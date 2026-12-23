import { describe, expect, it } from "vitest";
import { z } from "zod";

import { toolArgumentsOf } from "./tool-input.ts";
import { ToolInputError } from "./tool-io.ts";

describe("toolArgumentsOf refusal text", () => {
    it.each([
        {
            case: "a number field",
            input: z.strictObject({ ratio: z.number().optional() }),
            message: 'ratio must be a number, not "x"',
            value: { ratio: "x" },
        },
        {
            case: "an object field",
            input: z.strictObject({ filter: z.strictObject({}).optional() }),
            message: "filter must be an object, not 5",
            value: { filter: 5 },
        },
        {
            case: "a field of several types",
            input: z.strictObject({
                id: z.union([z.string(), z.int()]).optional(),
            }),
            message:
                "id must be a value its tools/list schema allows, not true",
            value: { id: true },
        },
    ])("names what $case takes", ({ input, message, value }) => {
        expect(() => toolArgumentsOf({ input, name: "probe" }, value)).toThrow(
            new ToolInputError(message)
        );
    });
});
