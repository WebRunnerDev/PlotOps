import { isRichTextWithinLimit } from "@/shared/ui/rich-text-editor/content";

export type DescriptionCommit =
    | { description: null | string; kind: "save" }
    | { kind: "too_long" }
    | { kind: "unchanged" };

/**
 * What closing, blurring or leaving the Description saves. Only an edit by
 * the person saves: a Description the editor merely reads back differently
 * (written over MCP, say) is not saved again, so it adds no "description
 * changed" Activity row or Watcher Notification (#444).
 */
export function resolveDescriptionCommit(input: {
    current: string;
    edited: boolean;
    maxLength: number;
    next: string;
}): DescriptionCommit {
    const { current, edited, maxLength, next } = input;
    if (!edited || next === current) return { kind: "unchanged" };
    if (!isRichTextWithinLimit(next, maxLength)) return { kind: "too_long" };
    return { description: next.length > 0 ? next : null, kind: "save" };
}
