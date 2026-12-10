import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    enterGuestDemo,
    GUEST_DEMO_ACTOR_NAME,
    GUEST_SEEDED_TASK_KEY,
} from "./helpers/guest-watch";

/** What a screen reader hears for the seeded FEAT-1 card (high Priority, Demo Guest). */
const SEEDED_CARD_NAME = `${GUEST_SEEDED_TASK_KEY}: Wire guest sign-in CTA, Priority: High, Assignee: ${GUEST_DEMO_ACTOR_NAME}`;

function seededCard(page: Page): Locator {
    return page.getByRole("button", { exact: true, name: SEEDED_CARD_NAME });
}

test.describe("Kanban card for screen readers", () => {
    test("names its key, title, Priority and Assignee", async ({ page }) => {
        await enterGuestDemo(page);

        await expect(seededCard(page)).toBeVisible();
    });

    test("its select checkbox is not inside a button", async ({ page }) => {
        await enterGuestDemo(page);

        const checkbox = page.getByRole("checkbox", {
            exact: true,
            name: `Select task ${GUEST_SEEDED_TASK_KEY}`,
        });
        await expect(checkbox).toHaveCount(1);
        expect(
            await checkbox.evaluate((element) =>
                Boolean(
                    element.parentElement?.closest('button, [role="button"]')
                )
            )
        ).toBe(false);
    });

    for (const key of ["Enter", "Space"]) {
        test(`${key} on the card opens the Task`, async ({ page }) => {
            await enterGuestDemo(page);

            await seededCard(page).focus();
            await page.keyboard.press(key);

            await expect(page).toHaveURL(/[?&]task=/, { timeout: 15_000 });
        });
    }

    test("Space on its checkbox selects the card without opening the Task", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        const checkbox = page.getByRole("checkbox", {
            exact: true,
            name: `Select task ${GUEST_SEEDED_TASK_KEY}`,
        });
        await checkbox.focus();
        await page.keyboard.press("Space");

        await expect(checkbox).toBeChecked();
        // Give a wrongly opened drawer time to put ?task= in the URL.
        await page.waitForTimeout(500);
        await expect(page).not.toHaveURL(/[?&]task=/);
    });
});
