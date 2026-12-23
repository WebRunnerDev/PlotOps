import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
    openSeededTaskDrawer,
    postTaskComment,
} from "./helpers/guest-watch";
import { afterNextPaint } from "./helpers/settle";

/** Seeded title of FEAT-1 (Sprint 14, first row). */
const SEEDED_TASK_TITLE = "Wire guest sign-in CTA";

/**
 * Starts a drag on the FEAT-1 row, cancels it with Escape, comes back to the
 * row and holds the button well past dnd-kit's 50 ms click guard before
 * releasing, so the release click lands on the row itself. Asserts the Task
 * did not open.
 *
 * The press lands in the key cell's padding, not on its text: the drag
 * re-renders the cell's content, and Chromium drops the click when the
 * pressed node is gone, which would hide the bug.
 */
async function cancelDragAndReleaseOverRow(
    page: Page
): Promise<{ keyCell: Locator; title: Locator }> {
    await enterGuestDemo(page);
    await openBacklog(page);

    const title = page.getByRole("button", {
        exact: true,
        name: SEEDED_TASK_TITLE,
    });
    await expect(title).toBeVisible({ timeout: 30_000 });
    const row = page.locator("tr", { has: title });
    const keyCell = row.getByText(GUEST_SEEDED_TASK_KEY, { exact: true });
    const keyTd = row.locator("td").filter({
        has: page.getByText(GUEST_SEEDED_TASK_KEY, { exact: true }),
    });
    await row.evaluate((element) => {
        element.scrollIntoView({ block: "center" });
    });
    await keyCell.hover();
    const box = await keyTd.boundingBox();
    if (!box) throw new Error("Task key cell has no bounding box");

    const x = box.x + 3;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y - 30, { steps: 4 });
    await page.mouse.move(x + 40, y - 60, { steps: 4 });
    await expect(row).toHaveClass(/opacity-40/);
    await page.keyboard.press("Escape");
    await expect(row).not.toHaveClass(/opacity-40/);
    await page.mouse.move(x, y, { steps: 4 });
    // The hold is the input under test (a press longer than dnd-kit's 50 ms
    // click guard), not a wait for the page.
    // eslint-disable-next-line no-restricted-properties
    await page.waitForTimeout(300);
    await page.mouse.up();
    // A wrongly opened drawer puts ?task= in the URL by then.
    await afterNextPaint(page);
    await expect(page).not.toHaveURL(/[?&]task=/);

    return { keyCell, title };
}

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

    test("Enter on the Task title opens the drawer after a drag", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await openBacklog(page);

        const title = page.getByRole("button", {
            exact: true,
            name: SEEDED_TASK_TITLE,
        });
        await expect(title).toBeVisible({ timeout: 30_000 });
        const row = page.locator("tr", { has: title });
        const keyCell = row.getByText(GUEST_SEEDED_TASK_KEY, { exact: true });
        // Centre the row so the drag stays clear of the viewport edges, where
        // dnd-kit auto-scrolls. hover() waits for the reveal to settle.
        await row.evaluate((element) => {
            element.scrollIntoView({ block: "center" });
        });
        await keyCell.hover();
        const box = await keyCell.boundingBox();
        if (!box) throw new Error("Task key cell has no bounding box");

        // Start a drag (past the 6px activation distance), cancel it with
        // Escape and release off the row: nothing moves, the row stays mounted.
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 20, y - 30, { steps: 4 });
        await page.mouse.move(x + 40, y - 60, { steps: 4 });
        await expect(row).toHaveClass(/opacity-40/);
        await page.keyboard.press("Escape");
        await expect(row).not.toHaveClass(/opacity-40/);
        await page.mouse.up();
        await expect(page).not.toHaveURL(/[?&]task=/);

        await title.focus();
        await page.keyboard.press("Enter");

        await expectTaskDrawerOpen(page);
    });

    test("releasing a cancelled drag over its row doesn't open the Task", async ({
        page,
    }) => {
        const { title } = await cancelDragAndReleaseOverRow(page);

        // The guard ends with that press: Enter works on the first try.
        await title.focus();
        await page.keyboard.press("Enter");
        await expectTaskDrawerOpen(page);
    });

    test("a plain click on a row opens the Task right after a drag", async ({
        page,
    }) => {
        const { keyCell } = await cancelDragAndReleaseOverRow(page);

        // One plain click, no warm-up click first.
        await keyCell.click();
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
