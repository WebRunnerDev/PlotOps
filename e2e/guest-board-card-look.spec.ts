import { expect, type Locator, type Page, test } from "@playwright/test";

import { boardCard, enterGuestDemo } from "./helpers/guest-watch";

/** The whole card around its open button. */
function card(page: Page, taskKey: string): Locator {
    return page
        .locator('[data-slot="card"]')
        .filter({ has: boardCard(page, taskKey) });
}

test.describe("Board card and Task title", () => {
    test("a past Deadline is overdue on a Task that is not done (BUG-369)", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        await expect(card(page, "FEAT-1").getByText("Overdue")).toHaveCount(1);
    });

    test("a past Deadline is not overdue on a done Task (BUG-369)", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        // The quiet colour of the key: it was red without a word (BUG-369).
        const quiet = await card(page, "TASK-5")
            .getByText("TASK-5", { exact: true })
            .evaluate((element) => getComputedStyle(element).color);
        await expect(card(page, "TASK-5").getByText("Jul 31")).toHaveCSS(
            "color",
            quiet
        );
        await expect(card(page, "TASK-5").getByText("Overdue")).toHaveCount(0);
    });

    test("the card title is 14px at weight 600 (BUG-369)", async ({ page }) => {
        await enterGuestDemo(page);

        const title = card(page, "FEAT-1").locator('[data-slot="card-title"]');
        await expect(title).toHaveCSS("font-size", "14px");
        await expect(title).toHaveCSS("font-weight", "600");
    });

    test("the Epic badge is as wide as its text (BUG-369)", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        const header = card(page, "FEAT-1").locator(
            '[data-slot="card-header"]'
        );
        const badge = header.locator(":scope > span[title]").first();
        const [badgeBox, headerBox] = await Promise.all([
            badge.boundingBox(),
            header.boundingBox(),
        ]);
        expect(badgeBox!.width).toBeLessThan(headerBox!.width * 0.8);
    });

    test("a long Epic name ends in an ellipsis inside the card (BUG-369)", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        const header = card(page, "FEAT-1").locator(
            '[data-slot="card-header"]'
        );
        const text = header.locator(":scope > span[title] > span").first();
        await text.evaluate((element) => {
            element.textContent = "A long Epic name ".repeat(12);
        });
        expect(
            await text.evaluate(
                (element) =>
                    element.scrollWidth > element.clientWidth &&
                    getComputedStyle(element).textOverflow === "ellipsis"
            )
        ).toBe(true);
        const [textBox, headerBox] = await Promise.all([
            text.boundingBox(),
            header.boundingBox(),
        ]);
        expect(textBox!.x + textBox!.width).toBeLessThanOrEqual(
            headerBox!.x + headerBox!.width
        );
    });

    test("an open Task's title is 19px at weight 600, and a long one wraps in full (BUG-369)", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await boardCard(page, "FEAT-1").press("Enter");

        const title = page.locator("#task-title");
        await expect(title).toHaveCSS("font-size", "19px");
        await expect(title).toHaveCSS("font-weight", "600");

        const oneLine = await title.evaluate((element) => element.clientHeight);
        await title.fill("A long Task title that wraps ".repeat(8).trim());
        const long = await title.evaluate((element) => ({
            client: element.clientHeight,
            scroll: element.scrollHeight,
        }));
        expect(long.client).toBeGreaterThan(oneLine);
        expect(long.scroll).toBeLessThanOrEqual(long.client);
    });
});
