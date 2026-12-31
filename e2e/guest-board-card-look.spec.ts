import { expect, type Locator, type Page, test } from "@playwright/test";

import { boardCard, enterGuestDemo } from "./helpers/guest-watch";

/** The whole card around its open button. */
function card(page: Page, taskKey: string): Locator {
    return page
        .locator('[data-slot="card"]')
        .filter({ has: boardCard(page, taskKey) });
}

/** WCAG contrast of an element's text on the backgrounds painted under it. */
async function textContrast(element: Locator): Promise<number> {
    return element.evaluate((node) => {
        const canvas = document.createElement("canvas").getContext("2d", {
            willReadFrequently: true,
        })!;
        const paint = (colors: string[]) => {
            for (const color of ["#fff", ...colors]) {
                canvas.fillStyle = color;
                canvas.fillRect(0, 0, 1, 1);
            }
            const [red = 0, green = 0, blue = 0] = [
                ...canvas.getImageData(0, 0, 1, 1).data,
            ].map((value) => {
                const channel = value / 255;
                return channel <= 0.04045
                    ? channel / 12.92
                    : ((channel + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        };
        const backgrounds: string[] = [];
        let current: Element | null = node;
        while (current) {
            backgrounds.unshift(getComputedStyle(current).backgroundColor);
            current = current.parentElement;
        }
        const below = paint(backgrounds);
        const text = paint([...backgrounds, getComputedStyle(node).color]);
        return (Math.max(below, text) + 0.05) / (Math.min(below, text) + 0.05);
    });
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

    // Without a 600 face the browser picks 500 and thickens it itself.
    for (const [script, sample] of [
        ["Latin", "Task"],
        ["Cyrillic", "Задача"],
    ] as const) {
        test(`the card title font has its own 600 face for ${script} (TASK-372)`, async ({
            page,
        }) => {
            await enterGuestDemo(page);

            const title = card(page, "FEAT-1").locator(
                '[data-slot="card-title"]'
            );
            const weights = await title.evaluate(async (element, text) => {
                const { fontFamily, fontSize, fontWeight } =
                    getComputedStyle(element);
                const faces = await document.fonts.load(
                    `${fontWeight} ${fontSize} ${fontFamily}`,
                    text
                );
                return faces.map((face) => face.weight);
            }, sample);
            expect(weights).toEqual(["600"]);
        });
    }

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

for (const theme of ["light", "dark"]) {
    test.describe(`Board text, ${theme} theme`, () => {
        test.beforeEach(async ({ page }) => {
            await page.addInitScript((value) => {
                localStorage.setItem("plotops-theme", value);
            }, theme);
            await enterGuestDemo(page);
        });

        test("a column's Task count has 4.5:1 (TASK-370)", async ({ page }) => {
            const count = page
                .locator('[data-column-id="todo"] > header')
                .getByText(/^\d+$/);

            expect(await textContrast(count)).toBeGreaterThanOrEqual(4.5);
        });

        test("a Repository name above the Board has 4.5:1 (TASK-370)", async ({
            page,
        }) => {
            const repository = page.getByText("web:", { exact: true });

            expect(await textContrast(repository)).toBeGreaterThanOrEqual(4.5);
        });

        test("the main button has 4.5:1 (TASK-270)", async ({ page }) => {
            const button = page
                .locator('[data-slot="button"].bg-primary')
                .first();

            expect(await textContrast(button)).toBeGreaterThanOrEqual(4.5);
        });

        test("the highlighted menu item has 4.5:1 (TASK-270)", async ({
            page,
        }) => {
            await page.getByRole("button", { name: "Sort" }).click();
            await page.keyboard.press("ArrowDown");
            const item = page.locator(
                '[role="menuitemradio"][data-highlighted]'
            );
            await expect(item).toHaveCount(1);

            expect(await textContrast(item)).toBeGreaterThanOrEqual(4.5);
        });
    });
}
