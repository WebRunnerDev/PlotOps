import { expect, type Locator, type Page, test } from "@playwright/test";

import { boardCard, enterGuestDemo } from "./helpers/guest-watch";

const TASK_KEY = "FEAT-1";

/** PageDown moves the drawer's content down, PageUp brings it back. */
async function expectPageKeysScroll(page: Page, body: Locator) {
    await page.keyboard.press("PageDown");
    await expect.poll(() => scrollTop(body)).toBeGreaterThan(100);
    await page.keyboard.press("PageUp");
    await expect.poll(() => scrollTop(body)).toBe(0);
}

/** Opens a Task whose content is taller than the drawer. */
async function openLongTask(page: Page): Promise<Locator> {
    await enterGuestDemo(page);
    await boardCard(page, TASK_KEY).click();
    const body = page.getByTestId("task-drawer-body");
    await expect(page.locator("#task-title")).toBeVisible();
    await expect
        .poll(() =>
            body.evaluate((node) => node.scrollHeight - node.clientHeight)
        )
        .toBeGreaterThan(0);
    return body;
}

function scrollTop(body: Locator): Promise<number> {
    return body.evaluate((node) => node.scrollTop);
}

test.describe("Task drawer: PageUp and PageDown (BUG-375)", () => {
    test("scroll the Task right after it opens", async ({ page }) => {
        const body = await openLongTask(page);
        await expect(body).toBeFocused();
        await expectPageKeysScroll(page, body);
    });

    test("scroll the Task after a click on plain text in it", async ({
        page,
    }) => {
        const body = await openLongTask(page);
        await page.locator("#task-title").focus();
        await body.click({ position: { x: 4, y: 4 } });
        await expectPageKeysScroll(page, body);
    });

    test("scroll the Task after a click on the drawer's header", async ({
        page,
    }) => {
        const body = await openLongTask(page);
        await page.locator("#task-title").focus();
        await page
            .locator('[data-slot="drawer-header"]')
            .click({ position: { x: 4, y: 4 } });
        await expectPageKeysScroll(page, body);
    });

    test("closing the drawer gives the focus back to the card", async ({
        page,
    }) => {
        await openLongTask(page);
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("task-drawer-body")).toHaveCount(0);
        await expect(boardCard(page, TASK_KEY)).toBeFocused();
    });
});
