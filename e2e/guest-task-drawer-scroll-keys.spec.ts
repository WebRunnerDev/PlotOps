import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    boardCard,
    enterGuestDemo,
    goToNotificationsFromBell,
} from "./helpers/guest-watch";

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

    test("scroll a linked Task opened from inside the drawer", async ({
        page,
    }) => {
        const body = await openLongTask(page);
        await body.getByRole("button", { name: /^FEAT-2/ }).click();
        await expect(page.locator("#task-title")).toHaveValue(
            "Mock CI builds for guest session"
        );
        await expectPageKeysScroll(page, body);
    });

    test("the key in the drawer's header can still be selected", async ({
        page,
    }) => {
        await openLongTask(page);
        await page
            .locator('[data-slot="drawer-header"]')
            .getByText(TASK_KEY, { exact: true })
            .dblclick();
        await expect
            .poll(() => page.evaluate(() => String(getSelection())))
            .toContain("FEAT");
    });

    test("Tab in Task Peek starts from Open on board", async ({ page }) => {
        await enterGuestDemo(page);
        await goToNotificationsFromBell(page);
        await page
            .getByTestId("notification-item")
            .filter({ hasText: "FEAT-2" })
            .first()
            .getByRole("button", { name: /FEAT-2/ })
            .click();
        const openOnBoard = page.getByTestId("task-peek-open-on-board");
        await expect(openOnBoard).toBeVisible();
        await expect(page.locator('[data-slot="drawer-popup"]')).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(openOnBoard).toBeFocused();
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
