import { cn } from "@/shared/lib/utils";

/**
 * Attributes of the ProseMirror node: its box classes, its id and ARIA.
 *
 * TipTap makes every editor `role="textbox"`, read-only ones too. This adds
 * what it leaves out: multi-line, read-only, and a name, so a screen reader
 * says what the field is and a test finds it with
 * `getByRole("textbox", { name })`: `ariaLabelledBy` names it by a label on
 * screen (its id), `ariaLabel` by text when no label is shown.
 */
export function editorAttributes({
    ariaLabel,
    ariaLabelledBy,
    compact,
    id,
    readOnly,
}: {
    ariaLabel?: string;
    ariaLabelledBy?: string;
    compact: boolean;
    id?: string;
    readOnly: boolean;
}): Record<string, string> {
    const attributes: Record<string, string> = {
        class: cn(
            compact ? "min-h-24 px-3 py-2.5" : "min-h-40 px-6 py-6",
            "w-full max-w-full overflow-x-hidden break-words text-sm leading-7 [overflow-wrap:anywhere]",
            "focus:outline-none focus:ring-0",
            // Compact read-only (comment body): keep chrome + p-6 so text
            // isn't flush to the box edge.
            compact && readOnly
                ? "min-h-0 cursor-default border border-input rounded-lg bg-muted/20 p-6 focus:border-input"
                : cn(
                      "border border-input rounded-lg focus:border-input",
                      readOnly && "cursor-default bg-muted/20"
                  )
        ),
    };
    if (id) attributes.id = id;
    attributes.role = "textbox";
    attributes["aria-multiline"] = "true";
    if (readOnly) attributes["aria-readonly"] = "true";
    if (ariaLabelledBy) {
        attributes["aria-labelledby"] = ariaLabelledBy;
    } else if (ariaLabel) {
        attributes["aria-label"] = ariaLabel;
    }
    return attributes;
}
