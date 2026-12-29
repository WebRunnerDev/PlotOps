import type { ColumnDefTemplate } from "@tanstack/react-table";
import type { ReactNode } from "react";

/**
 * A cell's or header's content, called as a function and never mounted as a
 * component, as `flexRender` would. The column definitions are built again
 * whenever a handler they close over changes (the Backlog passes a new
 * Estimate handler on each render, a drag start included), and each new
 * function would be a new component type: React would replace every cell's
 * content, and a press that started on it would lose its target, and its
 * release click, mid-drag (BUG-208). So a cell or header renderer passed
 * here calls no hooks.
 */
export function renderTemplate<TContext extends object>(
    template: ColumnDefTemplate<TContext> | undefined,
    context: TContext
): ReactNode {
    return typeof template === "function"
        ? (template(context) as ReactNode)
        : template;
}
