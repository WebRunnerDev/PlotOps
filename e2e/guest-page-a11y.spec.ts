import { expect, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

test.describe("Page landmarks (TASK-287)", () => {
    test("the top bar sits outside the one main landmark", async ({ page }) => {
        await enterGuestDemo(page);

        await expect(page.getByRole("main")).toHaveCount(1);
        await expect(page.getByRole("banner")).toBeVisible();
        await expect(page.getByRole("main").getByRole("banner")).toHaveCount(0);
    });

    test("the sign-in page has one main landmark", async ({ page }) => {
        await page.goto("/sign-in");

        await expect(page.getByTestId("guest-try-demo")).toBeVisible({
            timeout: 30_000,
        });
        await expect(page.getByRole("main")).toHaveCount(1);
    });

    test("the first Tab shows a skip link that moves focus into main", async ({
        browserName,
        page,
    }) => {
        await enterGuestDemo(page);
        await page.locator("body").focus();
        const skipLink = page.getByRole("link", {
            exact: true,
            name: "Skip to content",
        });

        // Safari tabs to links only with Option+Tab.
        await (browserName === "webkit"
            ? skipLink.focus()
            : page.keyboard.press("Tab"));
        await expect(skipLink).toBeFocused();
        await expect(skipLink).toBeInViewport();

        await page.keyboard.press("Enter");
        await expect(page.getByRole("main")).toBeFocused();
    });

    test("the skip link stays out of sight until focused", async ({ page }) => {
        await enterGuestDemo(page);

        const skipLink = page.getByRole("link", {
            exact: true,
            name: "Skip to content",
        });
        await expect(skipLink).toHaveCount(1);
        await expect(skipLink).not.toBeInViewport();
    });
});

test.describe("Field labels (TASK-286)", () => {
    test("the board search has its own label, not just a placeholder", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        const search = page.getByRole("searchbox", {
            exact: true,
            name: "Search Tasks",
        });
        await expect(search).toBeVisible();
        await expect(search).toHaveAttribute(
            "placeholder",
            "Search by key or title…"
        );
    });
});
