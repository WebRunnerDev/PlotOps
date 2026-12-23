import { expect, type Locator, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

/** Seeded title of FEAT-1: first row of the active Sprint (Sprint 14). */
const SEEDED_TASK_TITLE = "Wire guest sign-in CTA";

/** dnd-kit's live region: what a screen reader hears during a drag. */
function dragLiveRegion(page: Page): Locator {
    return page.locator('[id^="DndLiveRegion"]');
}

async function openBacklog(page: Page): Promise<Locator> {
    await enterGuestDemo(page);
    const url = new URL(page.url());
    url.pathname = url.pathname.replace(/(\/boards\/[^/]+).*$/, "$1/backlog");
    await page.goto(`${url.pathname}${url.search}`);
    const title = page.getByRole("button", {
        exact: true,
        name: SEEDED_TASK_TITLE,
    });
    await expect(title).toBeVisible({ timeout: 30_000 });
    return title;
}

/**
 * Space on the focused title, then the page's next task: dnd-kit listens
 * for the drag's own keys from a `setTimeout(0)` after pick-up, so a key
 * pressed at once would be lost (no person is that fast).
 */
async function pickUp(page: Page): Promise<void> {
    await page.keyboard.press("Space");
    await expect(dragLiveRegion(page)).toContainText("Picked up FEAT-1.");
    await page.evaluate(
        () =>
            new Promise((resolve) => {
                setTimeout(resolve, 0);
            })
    );
}

function sprintSection(page: Page, name: RegExp): Locator {
    return page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name }) });
}

test.describe("Backlog drag from the keyboard (TASK-255)", () => {
    test("a row's title tells a Manager how to drag it", async ({ page }) => {
        const title = await openBacklog(page);

        await expect(title).toHaveAccessibleDescription(
            /To pick up a task, press Space/
        );
    });

    test("Space, ArrowDown, Space moves a row to the next Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page);
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText(
            "FEAT-1 is over sprint “Sprint 15"
        );
        await page.keyboard.press("Space");

        await expect(
            sprintSection(page, /^Sprint 15/).getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            })
        ).toBeVisible();
        await expect(page).not.toHaveURL(/[?&]task=/);
    });

    test("Escape leaves a row picked up from the keyboard in its Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page);
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText("FEAT-1 is over");
        await page.keyboard.press("Escape");
        await expect(dragLiveRegion(page)).toContainText(
            "Moving FEAT-1 was cancelled."
        );

        await expect(
            sprintSection(page, /^Sprint 14/).getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            })
        ).toBeVisible();
        await expect(page).not.toHaveURL(/[?&]task=/);
    });

    test("Enter on a row's title still opens the Task", async ({ page }) => {
        const title = await openBacklog(page);

        await title.focus();
        await page.keyboard.press("Enter");

        await expect(page).toHaveURL(/[?&]task=/, { timeout: 15_000 });
    });
});

test.describe("Backlog drag from the keyboard on a narrow screen (TASK-255)", () => {
    test.use({ viewport: { height: 740, width: 375 } });

    test("Space, ArrowDown, Space moves a card to the next Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page);
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText(
            "FEAT-1 is over sprint “Sprint 15"
        );
        await page.keyboard.press("Space");

        await expect(
            sprintSection(page, /^Sprint 15/).getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            })
        ).toBeVisible();
    });
});
