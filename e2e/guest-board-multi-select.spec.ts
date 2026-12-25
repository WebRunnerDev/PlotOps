import { expect, type Locator, type Page, test } from "@playwright/test";

import { boardCard, enterGuestDemo } from "./helpers/guest-watch";

function column(page: Page, columnId: string): Locator {
    return page.locator(`[data-column-id="${columnId}"]`);
}

function selectCheckbox(page: Page, taskKey: string): Locator {
    return page.getByRole("checkbox", {
        exact: true,
        name: `Select task ${taskKey}`,
    });
}

test.describe("Kanban multi-select", () => {
    test("Shift-click on a checkbox selects the range from the last one (BUG-366)", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await page.getByRole("button", { name: "Entire board" }).click();
        const checkboxes = column(page, "todo").getByRole("checkbox");
        await expect(checkboxes.nth(3)).toBeAttached();

        // Hidden until the card is hovered; then all show while one is checked.
        await boardCard(page, "TASK-6").hover();
        await checkboxes.nth(0).click();
        await checkboxes.nth(2).click({ modifiers: ["Shift"] });

        for (const index of [0, 1, 2]) {
            await expect(checkboxes.nth(index)).toBeChecked();
        }
        await expect(checkboxes.nth(3)).not.toBeChecked();
    });

    // TASK-3 blocks FEAT-2 in the demo; FEAT-1 is free to close.
    test("a drop into Done moves the free Task and leaves the blocked one (BUG-367)", async ({
        page,
    }) => {
        await page.setViewportSize({ height: 900, width: 1800 });
        await enterGuestDemo(page);
        await boardCard(page, "FEAT-1").hover();
        await selectCheckbox(page, "FEAT-1").click();
        await selectCheckbox(page, "FEAT-2").click();

        const from = await boardCard(page, "FEAT-1").boundingBox();
        const to = await column(page, "done").boundingBox();
        if (!from || !to) throw new Error("the card or Done is not laid out");
        // The title's middle: the checkbox's hit area covers its corner.
        const x = from.x + from.width / 2;
        const y = from.y + from.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 30, y + 10, { steps: 4 });
        await page.mouse.move(to.x + to.width / 2, to.y + 200, { steps: 12 });
        await page.mouse.up();

        await expect(
            column(page, "done").getByRole("button", { name: /^FEAT-1: / })
        ).toBeVisible();
        await expect(
            column(page, "in_progress").getByRole("button", {
                name: /^FEAT-2: /,
            })
        ).toBeVisible();
        await expect(
            page.getByText(
                "A Task cannot enter Done while an open blocker exists"
            )
        ).toBeVisible();
    });
});
