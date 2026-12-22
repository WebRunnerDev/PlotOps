import { cleanup, render, screen } from "@testing-library/react";
import { type ComponentProps, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./confirm-dialog";

afterEach(cleanup);

function button(name: string) {
    return screen.getByRole("button", {
        name: new RegExp(name),
    }) as HTMLButtonElement;
}

function renderDialog(
    properties: Partial<ComponentProps<typeof ConfirmDialog>> = {}
) {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
        createElement(ConfirmDialog, {
            cancelLabel: "Cancel",
            confirmLabel: "Delete",
            description: "Gone for good.",
            onCancel,
            onConfirm,
            open: true,
            title: "Delete it?",
            ...properties,
        })
    );
    return { onCancel, onConfirm };
}

// A DOM render: hand-rolled confirms moved here (TASK-276) need a body,
// an icon and a confirm that waits on a choice while Cancel still works.
describe("ConfirmDialog", () => {
    it("shows the content it is given", () => {
        renderDialog({
            children: createElement("label", undefined, "Move Tasks to"),
        });

        expect(screen.getByText("Move Tasks to")).toBeTruthy();
    });

    it("shows the confirm icon before its label while not pending", () => {
        renderDialog({
            confirmIcon: createElement("svg", { "data-testid": "trash" }),
        });

        expect(
            button("Delete").querySelector('[data-testid="trash"]')
        ).not.toBeNull();
    });

    it("disables only the confirm button while confirmDisabled", () => {
        renderDialog({ confirmDisabled: true });

        expect(button("Delete").disabled).toBe(true);
        expect(button("Cancel").disabled).toBe(false);
    });

    it("disables both buttons while pending", () => {
        renderDialog({ pending: true });

        expect(button("Delete").disabled).toBe(true);
        expect(button("Cancel").disabled).toBe(true);
    });

    it.each(["default", "sm"] as const)(
        "renders the %s dialog size",
        (size) => {
            renderDialog({ size });

            expect(screen.getByRole("alertdialog").dataset.size).toBe(size);
        }
    );
});
