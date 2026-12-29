import { z } from "zod";

import { ToolInputError } from "./tool-io.ts";

/**
 * A tool's input as one zod strict object: callTool checks the arguments
 * against it before the handler runs, and tools/list gives clients the JSON
 * Schema made from it, so what is checked is what is advertised. A field of
 * the wrong type, a value outside its enum or bounds, or a field the tool
 * does not take is refused with a ToolInputError that names the field and
 * what it takes, so the agent can retry.
 *
 * What the schema cannot say (a UUID, a real date, Markdown in rich text, a
 * title's length) the handler still checks.
 */
export type ToolInput = z.ZodObject<z.ZodRawShape, z.core.$strict>;

/** A JSON Schema node as tools/list gives it. */
type SchemaNode = {
    [keyword: string]: unknown;
    anyOf?: SchemaNode[];
    enum?: unknown[];
    items?: SchemaNode;
    maximum?: number;
    maxItems?: number;
    maxLength?: number;
    minimum?: number;
    minItems?: number;
    properties?: Record<string, SchemaNode>;
    type?: string | string[];
};

/** Longest string an error quotes back; a longer one is told by its length. */
const QUOTED_INPUT_LENGTH = 40;

/** The JSON Schema of a tool's input, as tools/list sends it. */
export function inputJsonSchema(input: ToolInput): SchemaNode {
    const schema = plainNode(z.toJSONSchema(input) as SchemaNode);
    delete schema.$schema;
    return schema;
}

/**
 * The tool's arguments once they match its input; else a ToolInputError
 * naming every wrong field. No arguments read as no fields.
 */
export function toolArgumentsOf(
    tool: { input: ToolInput; name: string },
    rawArguments: unknown
): Record<string, unknown> {
    const result = tool.input.safeParse(rawArguments ?? {}, {
        reportInput: true,
    });
    if (result.success) return result.data;
    const schema = inputJsonSchema(tool.input);
    throw new ToolInputError(
        result.error.issues
            .map((issue) => issueText(tool.name, schema, issue))
            .join("; ")
    );
}

/** What a field takes, in words: "a whole number from 1 to 100", "one of …". */
function expectation(node: SchemaNode): string {
    const types = [node.type].flat();
    const base = node.enum
        ? `one of ${node.enum.filter((value) => value !== null).join(", ")}`
        : kindOf(
              node,
              types.find((type) => type !== "null")
          );
    return types.includes("null") ? `${base}, or null` : base;
}

function issueText(
    toolName: string,
    schema: SchemaNode,
    issue: z.core.$ZodIssue
): string {
    if (issue.code === "unrecognized_keys") {
        const fields = Object.keys(schema.properties ?? {});
        const keys = issue.keys.join(", ");
        return fields.length === 0
            ? `${toolName} takes no fields, not ${keys}`
            : `${toolName} does not take ${keys}; its fields are ${fields.join(", ")}`;
    }
    if (issue.path.length === 0) return "arguments must be an object";
    const field = issue.path
        .map((key, index) =>
            typeof key === "number"
                ? `[${key}]`
                : `${index ? "." : ""}${String(key)}`
        )
        .join("");
    if (issue.input === undefined) return `${field} is required`;
    let node = schema;
    for (const key of issue.path) {
        node =
            (typeof key === "number"
                ? node.items
                : node.properties?.[String(key)]) ?? {};
    }
    return `${field} must be ${expectation(node)}, not ${shown(issue.input)}`;
}

function kindOf(node: SchemaNode, type: string | undefined): string {
    const { maximum, maxItems, maxLength, minimum, minItems } = node;
    switch (type) {
        case "array": {
            const items = node.items?.type === "string" ? "strings" : "items";
            if (minItems !== undefined && maxItems !== undefined) {
                return `an array of ${minItems} to ${maxItems} ${items}`;
            }
            return maxItems === undefined
                ? `an array of ${items}`
                : `an array of at most ${maxItems} ${items}`;
        }
        case "boolean": {
            return "true or false";
        }
        case "integer": {
            if (minimum !== undefined && maximum !== undefined) {
                return `a whole number from ${minimum} to ${maximum}`;
            }
            return minimum === undefined
                ? "a whole number"
                : `a whole number, ${minimum} or more`;
        }
        case "number": {
            return "a number";
        }
        case "object": {
            return "an object";
        }
        case "string": {
            return maxLength === undefined
                ? "a string"
                : `a string of at most ${maxLength} characters`;
        }
        default: {
            // A union of types, or a kind no tool takes yet.
            return "a value its tools/list schema allows";
        }
    }
}

/**
 * zod writes a nullable enum or bounded string as `anyOf: [it, null]`, an
 * integer literal as a number, and its safe-integer limit as the bound an
 * integer leaves open; the schema clients have always read gives one node
 * with `type: [it, "null"]` (null among the enum values), "integer", and
 * only the bounds the tool sets.
 */
function plainNode(node: SchemaNode): SchemaNode {
    const { anyOf, ...rest } = node;
    if (rest.maximum === Number.MAX_SAFE_INTEGER) delete rest.maximum;
    if (rest.minimum === Number.MIN_SAFE_INTEGER) delete rest.minimum;
    const [inner, other] =
        anyOf?.filter((branch) => branch.type !== "null") ?? [];
    let result: SchemaNode = rest;
    if (anyOf?.length === 2 && inner && !other) {
        result = {
            ...inner,
            ...rest,
            type: [...[inner.type ?? []].flat(), "null"],
            ...(inner.enum && { enum: [...inner.enum, null] }),
        };
    }
    if (
        result.enum?.every(
            (value) => value === null || Number.isSafeInteger(value)
        )
    ) {
        result.type = [result.type ?? []]
            .flat()
            .map((type) => (type === "number" ? "integer" : type));
        if (result.type.length === 1) result.type = result.type[0];
    }
    if (result.properties) {
        result.properties = Object.fromEntries(
            Object.entries(result.properties).map(([key, value]) => [
                key,
                plainNode(value),
            ])
        );
    }
    if (result.items) result.items = plainNode(result.items);
    return result;
}

/** An argument as an error quotes it back. */
function shown(input: unknown): string {
    if (typeof input === "string") {
        return input.length > QUOTED_INPUT_LENGTH
            ? `a string of ${input.length} characters`
            : JSON.stringify(input);
    }
    if (Array.isArray(input)) return input.length === 0 ? "[]" : "an array";
    if (input !== null && typeof input === "object") return "an object";
    return String(input);
}
