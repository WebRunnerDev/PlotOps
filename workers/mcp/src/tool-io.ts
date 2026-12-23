import type { McpUser } from "./auth.ts";
import type { UserSupabase } from "./supabase.ts";
import type { ToolInput } from "./tool-input.ts";

/**
 * What every MCP tool module shares: the tool contract, argument parsing and
 * result text. It imports no tool module. Imports between tool modules go one
 * way: tools.ts registers task-content.ts's tools and uses its Task content
 * view, and task-content.ts imports nothing from tools.ts.
 *
 * A new or changed handler reads its arguments as the parsed type of its
 * schema, `z.infer<typeof input>` of the tool's `input`, not as
 * `Record<string, unknown>` re-narrowed by hand with optionalString or
 * requireString: there a field the schema and the handler disagree on turns
 * into undefined or null at runtime instead of failing to compile. The
 * existing handlers move to this in a follow-up.
 */
export type ToolContext = {
    clientId: null | string;
    supabase: UserSupabase;
    user: McpUser;
};

export type ToolDefinition = {
    description: string;
    /** Arguments the handler gets have matched `input` (tool-input.ts). */
    handler: (
        arguments_: Record<string, unknown>,
        context: ToolContext
    ) => Promise<ToolResult>;
    input: ToolInput;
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

export function jsonText(value: unknown): string {
    return JSON.stringify(value, null, 2);
}

/** A field the tool's input types as a string, or undefined when it is left out. */
export function optionalString(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}

export function optionalUuid(
    value: unknown,
    field: string
): string | undefined {
    if (value == undefined || value === "") return undefined;
    if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
        const key = field.endsWith("task_id") ? taskKeyOf(value) : undefined;
        throw new ToolInputError(
            key
                ? `${field} must be the Task's UUID, not its key: get_task with task_key "${key.toUpperCase()}" returns it as task.id`
                : `${field} must be a UUID`
        );
    }
    return value;
}

export function requireString(value: unknown, field: string): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new ToolInputError(`${field} is required`);
    }
    return value.trim();
}

export function requireUuid(value: unknown, field: string): string {
    const uuid = optionalUuid(value, field);
    if (!uuid) throw new ToolInputError(`${field} is required`);
    return uuid;
}

/** The value, trimmed, when it reads as a Task key such as BUG-12 (any case). */
export function taskKeyOf(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return TASK_KEY_PATTERN.test(trimmed) ? trimmed : undefined;
}
