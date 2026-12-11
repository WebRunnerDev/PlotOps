import { expect, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

/**
 * Seeded Bug whose bug-only "Steps to reproduce" field is filled. It sits
 * outside the active Sprint, so it has no card on the board: open its link.
 */
const BUG_KEY = "BUG-11";
const FIELD = "Steps to reproduce";
const SEEDED_VALUE = /Open board on slow 3G/;

async function chooseType(page: Page, type: string): Promise<void> {
    await page.locator("#task-type").click();
    await page.getByRole("option", { exact: true, name: type }).click();
}

test.describe("Task type change warns about hidden Custom fields", () => {
    test.beforeEach(async ({ page }) => {
        await enterGuestDemo(page);
        const projectPath = new URL(page.url()).pathname.replace(
            /\/boards\/.*$/,
            ""
        );
        await page.goto(`${projectPath}/tasks/${BUG_KEY}`);
        await expect(page.getByTestId("task-watchers")).toBeVisible({
            timeout: 30_000,
        });
        await expect(page.getByLabel(FIELD)).toHaveValue(SEEDED_VALUE);
    });

    test("Bug to Story with a filled bug-only field asks, and Cancel keeps Bug", async ({
        page,
    }) => {
        await chooseType(page, "Story");

        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toContainText(`Story has no field “${FIELD}”`);
        await expect(dialog).toContainText("change the type back to Bug");
        await dialog.getByRole("button", { name: "Cancel" }).click();

        await expect(dialog).toBeHidden();
        await expect(page.locator("#task-type")).toHaveText(/^Bug/);
        await expect(page.getByLabel(FIELD)).toHaveValue(SEEDED_VALUE);
    });

    test("confirming makes a Story, and back to Bug shows the value again", async ({
        page,
    }) => {
        await chooseType(page, "Story");
        await page
            .getByRole("alertdialog")
            .getByRole("button", { name: "Change to Story" })
            .click();

        await expect(page.locator("#task-type")).toHaveText(/^Story/);
        await expect(page.getByLabel(FIELD)).toHaveCount(0);

        await chooseType(page, "Bug");

        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await expect(page.locator("#task-type")).toHaveText(/^Bug/);
        await expect(page.getByLabel(FIELD)).toHaveValue(SEEDED_VALUE);
    });

    test("Bug to Story with the bug-only field emptied changes without asking", async ({
        page,
    }) => {
        await page.getByLabel(FIELD).fill("");
        // The field saves on blur.
        await page.getByLabel(FIELD).blur();

        await chooseType(page, "Story");

        await expect(page.locator("#task-type")).toHaveText(/^Story/);
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
    });
});
