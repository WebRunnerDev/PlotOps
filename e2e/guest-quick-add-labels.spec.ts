import { expect, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

test("a Label picked in quick add shows a check, not only a fill (TASK-270)", async ({
    page,
}) => {
    await enterGuestDemo(page);

    const column = page.locator('[data-column-id="todo"]');
    await column.getByRole("button", { name: "Add task" }).click();
    await column.getByRole("button", { name: "Labels" }).click();

    // Inside the popover: the chip that opens it shows the picked names too.
    const label = page
        .getByRole("dialog")
        .getByRole("button", { exact: true, name: "frontend" });
    await expect(label).toHaveAttribute("aria-pressed", "false");
    await expect(label.locator("svg")).toHaveCount(0);

    await label.click();

    await expect(label).toHaveAttribute("aria-pressed", "true");
    await expect(label.locator("svg")).toBeVisible();
});
