import { expect, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

/** The seeded active Sprint of the demo board (`guest-demo-seed.ts`). */
const GUEST_ACTIVE_SPRINT_ID = "b0000000-0000-4000-8000-000000000020";

async function openActiveSprintReport(page: Page): Promise<void> {
    await enterGuestDemo(page);
    const board = new URL(page.url()).pathname.replace(/\/$/, "");
    await page.goto(`${board}/sprints/${GUEST_ACTIVE_SPRINT_ID}`);
    await expect(
        page.getByRole("heading", { exact: true, name: "Burndown" })
    ).toBeVisible({ timeout: 30_000 });
}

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

    test("a click on page text leaves main unfocused", async ({ page }) => {
        await enterGuestDemo(page);
        const board = new URL(page.url()).pathname.replace(/\/$/, "");
        await page.goto(`${board}/sprints`);

        await page
            .getByText(
                "How active sprints are going, team velocity, and reports of past sprints."
            )
            .click();

        await expect(page.getByRole("main")).not.toBeFocused();
    });

    test("main is focusable only until focus leaves it after a skip", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const main = page.getByRole("main");
        await expect(main).not.toHaveAttribute("tabindex");

        await page
            .getByRole("link", { exact: true, name: "Skip to content" })
            .focus();
        await page.keyboard.press("Enter");
        await expect(main).toBeFocused();
        await page.keyboard.press("Tab");

        await expect(main).not.toHaveAttribute("tabindex");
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

test.describe("Burndown text alternative (TASK-289)", () => {
    test("Show as table lists each day's Ideal and Remaining", async ({
        page,
    }) => {
        await openActiveSprintReport(page);

        await page
            .getByRole("button", { exact: true, name: "Show as table" })
            .click();

        const table = page.getByRole("table");
        await expect(
            table.getByRole("columnheader", { exact: true, name: "Ideal" })
        ).toBeVisible();
        await expect(
            table.getByRole("columnheader", { exact: true, name: "Remaining" })
        ).toBeVisible();
        // Sprint 14 runs 2 Aug – 15 Aug: one row per day under the header.
        await expect(table.getByRole("row")).toHaveCount(15);
    });

    test("the table follows the Burnup view", async ({ page }) => {
        await openActiveSprintReport(page);

        await page.getByRole("button", { exact: true, name: "Burnup" }).click();
        await page
            .getByRole("button", { exact: true, name: "Show as table" })
            .click();

        const table = page.getByRole("table");
        for (const name of ["Ideal", "Scope", "Completed"]) {
            await expect(
                table.getByRole("columnheader", { exact: true, name })
            ).toBeVisible();
        }
    });
});

test.describe("Reduced motion (TASK-284)", () => {
    test("a menu fades in without the zoom or the slide", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await enterGuestDemo(page);

        await page
            .getByRole("button", { exact: true, name: "Account menu" })
            .click();
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();

        const enter = await menu.evaluate((element) => {
            const style = getComputedStyle(element);
            return {
                scale: style.getPropertyValue("--tw-enter-scale").trim(),
                translateY: style
                    .getPropertyValue("--tw-enter-translate-y")
                    .trim(),
            };
        });
        // tw-animate-css writes the zero as "0" or "0px" depending on version.
        expect(enter.scale).toBe("1");
        expect(enter.translateY).toMatch(/^0(px)?$/);
    });
});
