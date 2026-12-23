import { expect, type Locator, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";
import { afterNextPaint } from "./helpers/settle";

/** Seeded title of FEAT-1: first row of the active Sprint (Sprint 14). */
const SEEDED_TASK_TITLE = "Wire guest sign-in CTA";

/** Primary modifier for "add to selection": ⌘ on macOS, Ctrl elsewhere. */
const TOGGLE_MODIFIER = process.platform === "darwin" ? "Meta" : "Control";

/** Click a row's key cell: off the title button and the checkbox. */
async function clickRow(
    row: Locator,
    modifiers: Array<"Control" | "Meta" | "Shift"> = []
): Promise<void> {
    await row.locator("td").nth(1).click({ modifiers });
}

async function expectNoDrawer(page: Page): Promise<void> {
    // A wrongly opened drawer puts ?task= in the URL by then.
    await afterNextPaint(page);
    await expect(page).not.toHaveURL(/[?&]task=/);
}

/** The active Sprint's desktop rows, in their on-screen order. */
async function openActiveSprintRows(page: Page): Promise<Locator> {
    await enterGuestDemo(page);
    const url = new URL(page.url());
    url.pathname = url.pathname.replace(/(\/boards\/[^/]+).*$/, "$1/backlog");
    await page.goto(`${url.pathname}${url.search}`);

    const title = page.getByRole("button", {
        exact: true,
        name: SEEDED_TASK_TITLE,
    });
    await expect(title).toBeVisible({ timeout: 30_000 });
    const rows = page.locator("tbody", { has: title }).locator("tr");
    await expect(rows.nth(3)).toBeVisible();
    return rows;
}

test.describe("Backlog rows select with Ctrl/⌘ and Shift (BUG-307)", () => {
    test("Ctrl/⌘-click toggles a row instead of opening the Task", async ({
        page,
    }) => {
        const rows = await openActiveSprintRows(page);

        await clickRow(rows.nth(0), [TOGGLE_MODIFIER]);
        await clickRow(rows.nth(2), [TOGGLE_MODIFIER]);
        await expectNoDrawer(page);
        await expect(rows.nth(0)).toHaveAttribute("data-state", "selected");
        await expect(rows.nth(1)).not.toHaveAttribute("data-state");
        await expect(rows.nth(2)).toHaveAttribute("data-state", "selected");
        // Firefox selects the clicked table cell on a Ctrl-press.
        expect(
            await page.evaluate(() => globalThis.getSelection()?.toString())
        ).toBe("");

        await clickRow(rows.nth(0), [TOGGLE_MODIFIER]);
        await expect(rows.nth(0)).not.toHaveAttribute("data-state");
        await expect(rows.nth(2)).toHaveAttribute("data-state", "selected");
    });

    test("Shift-click selects every row from the last toggled one", async ({
        page,
    }) => {
        const rows = await openActiveSprintRows(page);

        await clickRow(rows.nth(0), [TOGGLE_MODIFIER]);
        await clickRow(rows.nth(3), ["Shift"]);
        await expectNoDrawer(page);
        for (const index of [0, 1, 2, 3]) {
            await expect(rows.nth(index)).toHaveAttribute(
                "data-state",
                "selected"
            );
        }
        await expect(rows.nth(4)).not.toHaveAttribute("data-state");
        // Shift-press must not select the page text between the rows.
        expect(
            await page.evaluate(() => globalThis.getSelection()?.toString())
        ).toBe("");
    });

    test("Shift-click on a checkbox selects the range from the last checkbox", async ({
        page,
    }) => {
        const rows = await openActiveSprintRows(page);

        await rows.nth(1).getByRole("checkbox").click();
        await rows
            .nth(3)
            .getByRole("checkbox")
            .click({ modifiers: ["Shift"] });
        await expect(rows.nth(0)).not.toHaveAttribute("data-state");
        for (const index of [1, 2, 3]) {
            await expect(rows.nth(index)).toHaveAttribute(
                "data-state",
                "selected"
            );
            await expect(rows.nth(index).getByRole("checkbox")).toBeChecked();
        }

        // Shift-click on a selected row clears the range back to its anchor.
        await rows
            .nth(1)
            .getByRole("checkbox")
            .click({ modifiers: ["Shift"] });
        for (const index of [1, 2, 3]) {
            await expect(rows.nth(index)).not.toHaveAttribute("data-state");
        }
    });

    test("a plain click still opens the Task", async ({ page }) => {
        const rows = await openActiveSprintRows(page);

        await clickRow(rows.nth(0));
        await expect(page).toHaveURL(/[?&]task=/, { timeout: 15_000 });
    });
});
