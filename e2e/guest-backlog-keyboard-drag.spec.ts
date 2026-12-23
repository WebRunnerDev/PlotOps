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
            /^To pick up a Task, press Space\. Move it with the arrow keys to a Sprint, the Backlog or an Epic, .*Escape or Tab to cancel\./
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
            "Moving FEAT-1 over Sprint “Sprint 15"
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
        await expect(dragLiveRegion(page)).toContainText("Moving FEAT-1 over");
        await page.keyboard.press("Space");

        const moved = sprintSection(page, /^Sprint 15/).getByRole("button", {
            exact: true,
            name: SEEDED_TASK_TITLE,
        });
        await expect(moved).toBeVisible();
        await expect(moved).toBeFocused();
    });

    test("a row taken to the next Sprint and back is said to be back at the start", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page, "FEAT-1");
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText(
            "Moving FEAT-1 over Sprint “Sprint 15"
        );
        await page.keyboard.press("ArrowUp");

        await expect(dragLiveRegion(page)).toContainText(
            "Moving FEAT-1: back at the start."
        );
        await page.keyboard.press("Escape");
    });

    test("picking up one of several selected rows names how many more move", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const sprint = sprintSection(page, /^Sprint 14/);
        for (const key of ["FEAT-1", "FEAT-2"]) {
            await sprint
                .locator("tr", { hasText: key })
                .getByRole("checkbox")
                .check();
        }

        await title.focus();
        await pickUp(page, "FEAT-1 and 1 more");
        await page.keyboard.press("Escape");

        await expect(dragLiveRegion(page)).toContainText(
            "Cancelled moving FEAT-1 and 1 more."
        );
    });

    test("Escape leaves a row picked up from the keyboard in its Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);

        await title.focus();
        await pickUp(page, "FEAT-1");
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText("Moving FEAT-1 over");
        await page.keyboard.press("Escape");
        await expect(dragLiveRegion(page)).toContainText(
            "Cancelled moving FEAT-1."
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
            "Moving FEAT-1 over Sprint “Sprint 15"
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
