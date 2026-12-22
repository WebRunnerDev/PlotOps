import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
} from "@testing-library/react";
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
    const dialog = {
        cancelLabel: "Cancel",
        confirmLabel: "Delete",
        description: "Gone for good.",
        onCancel: vi.fn(),
        onConfirm: vi.fn(),
        open: true,
        title: "Delete it?",
        ...properties,
    };
    render(createElement(ConfirmDialog, dialog));
    return dialog;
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

    it("shows the confirm icon before its label", () => {
        renderDialog({
            confirmIcon: createElement("svg", { "data-testid": "trash" }),
        });

        expect(button("Delete").firstElementChild).toBe(
            screen.getByTestId("trash")
        );
    });

    it("shows the spinner in place of the confirm icon while pending", () => {
        renderDialog({
            confirmIcon: createElement("svg", { "data-testid": "trash" }),
            pending: true,
        });

        expect(
            button("Delete").querySelector('[data-testid="trash"]')
        ).toBeNull();
        expect(
            button("Delete").querySelector('[role="status"]')
        ).not.toBeNull();
    });

    it("runs an async confirm once when clicked twice before it settles", () => {
        const { onConfirm } = renderDialog({
            onConfirm: vi.fn(() => new Promise<void>(() => {})),
        });

        fireEvent.click(button("Delete"));
        fireEvent.click(button("Delete"));

        expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it("disables both buttons while an async confirm runs", () => {
        renderDialog({
            onConfirm: vi.fn(() => new Promise<void>(() => {})),
        });

        fireEvent.click(button("Delete"));

        expect(button("Delete").disabled).toBe(true);
        expect(button("Cancel").disabled).toBe(true);
    });

    it.each([
        ["resolves", () => Promise.resolve()],
        ["rejects", () => Promise.reject(new Error("refused"))],
    ])(
        "enables the buttons again once an async confirm %s",
        async (_outcome, run) => {
            renderDialog({ onConfirm: vi.fn(run) });

            await act(async () => {
                fireEvent.click(button("Delete"));
                await Promise.resolve();
            });

            expect(button("Delete").disabled).toBe(false);
            expect(button("Cancel").disabled).toBe(false);
        }
    );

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
