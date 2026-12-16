import { expect, test } from "@playwright/test";

import {
    boardCard,
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
} from "./helpers/guest-watch";

test.describe("Subtask type in the Task drawer (BUG-340)", () => {
    test("a Subtask created as Bug is a Bug", async ({ page }) => {
        await enterGuestDemo(page);
        await boardCard(page, GUEST_SEEDED_TASK_KEY).click();
        const drawer = page.getByRole("dialog");
        const subtasks = drawer.locator("section", {
            has: page.getByRole("heading", { exact: true, name: "Subtasks" }),
        });

        await subtasks
            .getByRole("button", { exact: true, name: "Add" })
            .click();
        await subtasks.getByRole("combobox", { name: "Subtask type" }).click();
        await page.getByRole("option", { name: "Bug" }).click();
        const title = subtasks.getByRole("textbox", { name: "Subtask title…" });
        await expect(title).toBeFocused();
        await title.fill("Broken retry button");
        await title.press("Enter");

        const created = page.getByText(/^Subtask \S+ created$/);
        await expect(created).toBeVisible();
        const toast = await created.textContent();
        const key = toast?.split(" ")[1];

        await subtasks.getByText("Broken retry button").click();
        await expect(page).toHaveURL(new RegExp(`[?&]task=${key}`));
        await expect(
            page.getByRole("dialog").getByRole("combobox", { name: "Type" })
        ).toContainText("Bug");
    });

    test("an empty Subtask form closes on a click away after a type is picked", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await boardCard(page, GUEST_SEEDED_TASK_KEY).click();
        const drawer = page.getByRole("dialog");
        const subtasks = drawer.locator("section", {
            has: page.getByRole("heading", { exact: true, name: "Subtasks" }),
        });

        await subtasks
            .getByRole("button", { exact: true, name: "Add" })
            .click();
        await subtasks.getByRole("combobox", { name: "Subtask type" }).click();
        await page.getByRole("option", { name: "Bug" }).click();
        const title = subtasks.getByRole("textbox", { name: "Subtask title…" });
        await expect(title).toBeFocused();

        await subtasks
            .getByRole("heading", { exact: true, name: "Subtasks" })
            .click();
        await expect(title).toHaveCount(0);
    });
});
