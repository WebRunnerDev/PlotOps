import type { z } from "zod";

import type { McpUser } from "./auth.ts";
import type { UserSupabase } from "./supabase.ts";
import type { ToolInput } from "./tool-input.ts";

/**
 * What every MCP tool module shares: the tool contract, argument parsing and
 * result text. It imports no tool module. Imports between tool modules go one
 * way: tools.ts registers task-content.ts's tools and uses its Task content
 * view, and task-content.ts imports nothing from tools.ts.
 *
 * A tool is made with defineTool, and its handler reads its arguments as
 * the parsed type of its input, `z.infer<typeof input>`, never as
 * `Record<string, unknown>` re-narrowed by hand: there a field the schema and
 * the handler disagree on turns into undefined or null at runtime instead of
 * failing to compile. The helpers below take the type the schema gives, so a
 * handler checks only what the schema cannot say (a UUID, a blank string).
 */
export type ToolContext = {
    clientId: null | string;
    supabase: UserSupabase;
    user: McpUser;
};

/** A tool as callTool and tools/list see it; make one with defineTool. */
export type ToolDefinition<Input extends ToolInput = ToolInput> = {
    description: string;
    /** Arguments the handler gets have matched `input` (tool-input.ts). */
    handler: (
        arguments_: z.infer<Input>,
        context: ToolContext
    ) => Promise<ToolResult>;
    input: Input;
    name: string;
    readOnly: boolean;
};

export type ToolResult = {
    images?: ToolImage[];
    isError?: boolean;
    resourceId?: null | string;
    resourceType?: null | string;
    text: string;
};

/** An image the client shows to the model, sent as an MCP image content block. */
type ToolImage = {
    /** Base64 of the file's bytes. */
    data: string;
    mimeType: string;
};

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A Task key: type prefix and project sequence, e.g. BUG-12 (DB writes it upper case). */
const TASK_KEY_PATTERN = /^[a-z]+-\d+$/i;

export class ToolInputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ToolInputError";
    }
}

export function asRecord(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return {};
    }
    return value as Record<string, unknown>;
}

/**
 * A tool whose handler takes the parsed type of its own input: a handler that
 * reads a field the input does not give, or gives another type, fails to
 * compile.
 */
export function defineTool<Input extends ToolInput>(
    tool: ToolDefinition<Input>
): ToolDefinition {
    // callTool parses the arguments with this same input before the handler
    // runs, so the handler gets the type it was checked against here.
    return tool as unknown as ToolDefinition;
}

export function jsonText(value: unknown): string {
    return JSON.stringify(value, null, 2);
}

/** The text trimmed; a blank one is refused as missing. */
export function nonBlank(value: string, field: string): string {
    const trimmed = value.trim();
    if (trimmed === "") throw new ToolInputError(`${field} is required`);
    return trimmed;
}

/** A UUID field; left out, null or empty reads as undefined. */
export function optionalUuid(
    value: null | string | undefined,
    field: string
): string | undefined {
    if (value == undefined || value === "") return undefined;
    if (!UUID_PATTERN.test(value)) {
        const key = field.endsWith("task_id") ? taskKeyOf(value) : undefined;
        throw new ToolInputError(
            key
                ? `${field} must be the Task's UUID, not its key: get_task with task_key "${key.toUpperCase()}" returns it as task.id`
                : `${field} must be a UUID`
        );
    }
    return value;
}

export function requireUuid(
    value: null | string | undefined,
    field: string
): string {
    const uuid = optionalUuid(value, field);
    if (!uuid) throw new ToolInputError(`${field} is required`);
    return uuid;
}

/** The value, trimmed, when it reads as a Task key such as BUG-12 (any case). */
export function taskKeyOf(
    value: null | string | undefined
): string | undefined {
    if (value == undefined) return undefined;
    const trimmed = value.trim();
    return TASK_KEY_PATTERN.test(trimmed) ? trimmed : undefined;
}
