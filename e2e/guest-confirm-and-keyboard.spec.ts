import { expect, type Page, test } from "@playwright/test";

import {
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
    openSeededTaskDrawer,
    postTaskComment,
} from "./helpers/guest-watch";

/** Seeded title of FEAT-1 (Sprint 14, first row). */
const SEEDED_TASK_TITLE = "Wire guest sign-in CTA";

async function expectTaskDrawerOpen(page: Page): Promise<void> {
    await expect(page).toHaveURL(/[?&]task=/, { timeout: 15_000 });
    await expect(page.getByTestId("task-watchers")).toBeVisible({
        timeout: 30_000,
    });
}

async function openBacklog(page: Page): Promise<void> {
    const url = new URL(page.url());
    url.pathname = url.pathname.replace(/(\/boards\/[^/]+).*$/, "$1/backlog");
    await page.goto(`${url.pathname}${url.search}`);
}

test.describe("Backlog rows open from the keyboard (#440)", () => {
    test("Enter on the Task title opens the drawer", async ({ page }) => {
        await enterGuestDemo(page);
        await openBacklog(page);

        const title = page.getByRole("button", {
            exact: true,
            name: SEEDED_TASK_TITLE,
        });
        await expect(title).toBeVisible({ timeout: 30_000 });
        await title.focus();
        await page.keyboard.press("Enter");

        await expectTaskDrawerOpen(page);
    });

    test("a Manager row is not a focus stop around the title button", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await openBacklog(page);

        const row = page.locator("tr", {
            has: page.getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            }),
        });
        await expect(row).toBeVisible({ timeout: 30_000 });
        await expect(row).not.toHaveAttribute("role", "button");
        await expect(row).not.toHaveAttribute("tabindex");
    });

    test("priority dot has an accessible name", async ({ page }) => {
        await enterGuestDemo(page);
        await openBacklog(page);

        const row = page.locator("tr", {
            has: page.getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            }),
        });
        await expect(
            row.getByRole("img", { name: /^(High|Высокий)$/ })
        ).toBeVisible({ timeout: 30_000 });
    });
});

test.describe("Destructive actions confirm or offer Undo (#441, #450)", () => {
    test("deleting a Comment asks first; Cancel keeps it", async ({ page }) => {
        await enterGuestDemo(page);
        await openSeededTaskDrawer(page, GUEST_SEEDED_TASK_KEY);

        const body = `Confirm delete ${Date.now()}`;
        await postTaskComment(page, body);
        const comment = page
            .locator("[data-comment-id]")
            .filter({ hasText: body });

        await comment
            .getByRole("button", { name: /^(Delete|Удалить)$/ })
            .click();
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: /^(Cancel|Отмена)$/ }).click();
        await expect(dialog).toBeHidden();
        await expect(comment).toBeVisible();

        await comment
            .getByRole("button", { name: /^(Delete|Удалить)$/ })
            .click();
        await dialog
            .getByRole("button", { name: /^(Delete|Удалить)$/ })
            .click();
        await expect(
            page.getByText(/Comment deleted|Комментарий удалён/i)
        ).toBeVisible({ timeout: 15_000 });
        await expect(comment).toHaveCount(0);
    });

    test("removing a blocker link offers Undo that restores it", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        // FEAT-2 is blocked by TASK-3 in the seed.
        await openSeededTaskDrawer(page, "FEAT-2");

        const remove = page.getByRole("button", {
            name: /^(Remove link to|Убрать связь с) TASK-3$/,
        });
        await remove.click();
        await expect(remove).toHaveCount(0, { timeout: 15_000 });

        await page.getByRole("button", { name: /^(Undo|Отменить)$/ }).click();
        // Innermost div holding both = the Blocked by group: direction kept.
        const blockedBy = page
            .locator("div")
            .filter({ has: page.getByText(/^(Blocked by|Заблокирована)$/) })
            .filter({ has: remove });
        await expect(blockedBy.last()).toBeVisible({ timeout: 15_000 });
        await expect(
            blockedBy.last().getByText(/^(Blocked by|Заблокирована)$/)
        ).toBeVisible();
    });
});
