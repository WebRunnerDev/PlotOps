import { expect, test } from "@playwright/test";

import {
    dragLiveRegion,
    openBacklog,
    pickUp,
    SEEDED_TASK_TITLE,
    sprintSection,
} from "./helpers/drag";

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
        await pickUp(page, "FEAT-1");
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

    test("a row dropped from the keyboard in the next Sprint keeps focus on its title", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page, "FEAT-1");
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText("FEAT-1 is over");
        await page.keyboard.press("Space");

        const moved = sprintSection(page, /^Sprint 15/).getByRole("button", {
            exact: true,
            name: SEEDED_TASK_TITLE,
        });
        await expect(moved).toBeVisible();
        await expect(moved).toBeFocused();
    });

    test("Escape leaves a row picked up from the keyboard in its Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page, "FEAT-1");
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
        await pickUp(page, "FEAT-1");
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
