import { expect, test } from "@playwright/test";

import {
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
    openSeededTaskDrawer,
} from "./helpers/guest-watch";

test.describe("A refused delete from the Task drawer (BUG-350)", () => {
    test("leaves the confirm dialog open to a screen reader, focus in it", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await openSeededTaskDrawer(page);
        await page.getByRole("button", { name: "Archive task" }).click();
        await expect(
            page.getByText(`Task ${GUEST_SEEDED_TASK_KEY} archived`)
        ).toBeVisible();
        // A drawer still closing would open again under the archive dialog.
        await expect(page.locator('[data-slot="drawer-popup"]')).toHaveCount(0);

        await page
            .getByRole("button", { exact: true, name: "Archive" })
            .click();
        await page
            .getByRole("dialog", { name: "Archived tasks" })
            .getByRole("button", { name: "View" })
            .click();
        await page
            .locator('[data-slot="drawer-popup"]')
            .getByRole("button", { name: "Delete task" })
            .click();
        const confirm = page.getByRole("alertdialog");
        await expect(confirm).toBeVisible();

        // The Guest sandbox clones itself on every read: the next read, the
        // delete's, throws as a refused request would.
        await page.evaluate(() => {
            const original = globalThis.structuredClone;
            globalThis.structuredClone = (() => {
                globalThis.structuredClone = original;
                throw new Error("delete refused");
            }) as typeof structuredClone;
        });
        await confirm
            .getByRole("button", { exact: true, name: "Delete" })
            .click();
        await expect(
            page.getByText("Could not delete this task")
        ).toBeVisible();

        await expect(confirm).toBeVisible();
        await expect(
            confirm.getByRole("button", { exact: true, name: "Delete" })
        ).toBeEnabled();
        await expect(
            confirm.getByRole("button", { exact: true, name: "Cancel" })
        ).toBeEnabled();
        expect(
            await confirm.evaluate((dialog) =>
                dialog.contains(document.activeElement)
            )
        ).toBe(true);
    });
});
