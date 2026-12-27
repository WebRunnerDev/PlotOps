import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    boardCard,
    enterGuestDemo,
    goToNotificationsFromBell,
    openSeededTaskDrawer,
} from "./helpers/guest-watch";

const LONG_TEXT = "A sentence long enough to fill the line. ".repeat(10);

function card(page: Page, taskKey: string): Locator {
    return page
        .locator('[data-slot="card"]')
        .filter({ has: boardCard(page, taskKey) });
}

function drawerDescription(page: Page): Locator {
    return page.locator('[data-slot="drawer-description"]');
}

async function fontSize(element: Locator): Promise<number> {
    return element.evaluate((node) =>
        Number.parseFloat(getComputedStyle(node).fontSize)
    );
}

/** Opens a Task and puts `html` in its Description editor. */
async function showDescription(page: Page, html: string): Promise<Locator> {
    await openSeededTaskDrawer(page);
    const editor = page.getByRole("textbox", { name: "Description" });
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await editor.evaluate((node, content) => {
        (
            node as unknown as {
                editor: {
                    commands: { setContent: (value: string) => void };
                };
            }
        ).editor.commands.setContent(content);
    }, html);
    return editor;
}

async function width(element: Locator): Promise<number> {
    return element.evaluate((node) => node.getBoundingClientRect().width);
}

test.describe("Board and Task visual hierarchy (TASK-371)", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ height: 900, width: 1440 });
        await enterGuestDemo(page);
    });

    test("New Task is filled and the Sprint start is outlined", async ({
        page,
    }) => {
        const background = (name: RegExp) =>
            page
                .getByRole("button", { name })
                .evaluate((node) => getComputedStyle(node).backgroundColor);
        const archive = await background(/^Archive$/);

        expect(await background(/^Start Sprint 15/)).toBe(archive);
        expect(await background(/^New Task$/)).not.toBe(archive);
    });

    for (const [kind, taskKey, text] of [
        ["one PR", "TASK-3", "#15"],
        ["several PRs", "FEAT-1", /^2 PR/],
    ] as const) {
        test(`a card's PR text is no larger than its key: ${kind}`, async ({
            page,
        }) => {
            const key = card(page, taskKey).getByText(taskKey, { exact: true });
            const pr = card(page, taskKey).getByText(text);

            expect(await fontSize(pr)).toBeLessThanOrEqual(await fontSize(key));
        });
    }

    test("a card's Estimate says it is points", async ({ page }) => {
        await expect(card(page, "FEAT-1").getByText("5 pts")).toBeVisible();
    });

    test("an open Task's header keeps its description for screen readers only", async ({
        page,
    }) => {
        await openSeededTaskDrawer(page);

        await expect(drawerDescription(page)).toHaveText(
            "Edit task details and GitHub links"
        );
        expect(await width(drawerDescription(page))).toBeLessThanOrEqual(1);
    });

    test("an archived Task's header shows that it is archived", async ({
        page,
    }) => {
        await openSeededTaskDrawer(page);
        await page.getByRole("button", { name: "Archive task" }).click();
        await expect(page.locator('[data-slot="drawer-popup"]')).toHaveCount(0);
        await page
            .getByRole("button", { exact: true, name: "Archive" })
            .click();
        await page
            .getByRole("dialog", { name: "Archived tasks" })
            .getByRole("button", { name: "View" })
            .click();

        const description = page.getByText("This task is archived.");
        await expect(description).toBeVisible();
        expect(await width(description)).toBeGreaterThan(100);
    });

    test("Task Peek's header shows the Project and Board", async ({ page }) => {
        await goToNotificationsFromBell(page);
        await page
            .getByTestId("notification-item")
            .filter({ hasText: "FEAT-2" })
            .first()
            .getByRole("button", { name: /FEAT-2/ })
            .click();

        await expect(page.getByText("Web + API / Board")).toBeVisible();
    });

    for (const [name, html, selector] of [
        ["a paragraph", `<p>${LONG_TEXT}</p>`, "p"],
        ["a list item", `<ul><li><p>${LONG_TEXT}</p></li></ul>`, "li p"],
        ["a heading", `<h2>${LONG_TEXT}</h2>`, "h2"],
    ] as const) {
        test(`Description text keeps a readable line: ${name}`, async ({
            page,
        }) => {
            const editor = await showDescription(page, html);

            expect(await width(editor)).toBeGreaterThan(700);
            expect(await width(editor.locator(selector))).toBe(528);
        });
    }

    for (const [name, html, selector] of [
        [
            "a table",
            `<table><tbody><tr><td><p>${LONG_TEXT}</p></td></tr></tbody></table>`,
            "td p",
        ],
        ["code", `<pre><code>${LONG_TEXT}</code></pre>`, "pre"],
        ["an image", `<img width="700" src="/favicon.svg">`, "img"],
    ] as const) {
        test(`Description content may be wider than its text: ${name}`, async ({
            page,
        }) => {
            const editor = await showDescription(page, html);

            await expect
                .poll(() => width(editor.locator(selector)))
                .toBeGreaterThan(650);
        });
    }

    for (const align of ["center", "right"]) {
        test(`Description text lines up with an image: ${align}`, async ({
            page,
        }) => {
            const editor = await showDescription(
                page,
                `<p style="text-align: ${align}">Caption</p><img width="300" data-align="${align}" src="/favicon.svg">`
            );
            const edge = (selector: string) =>
                editor
                    .locator(selector)
                    .first()
                    .evaluate((node, side) => {
                        const box = node.getBoundingClientRect();
                        return side === "right"
                            ? box.right
                            : box.left + box.width / 2;
                    }, align);
            await expect.poll(() => width(editor.locator("img"))).toBe(300);

            const difference = (await edge("p")) - (await edge("img"));
            expect(Math.abs(difference)).toBeLessThanOrEqual(1);
        });
    }
});

test.describe("A card in Russian, 375px (TASK-371)", () => {
    test.use({ locale: "ru-RU", viewport: { height: 812, width: 375 } });

    // The longest top row: with "8 баллов" in it the key was cut off.
    test("shows its whole key beside a blocker and two PRs", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await expect(card(page, "FEAT-2").getByText("8 баллов")).toHaveCount(1);
        const key = card(page, "FEAT-2").getByText("FEAT-2", { exact: true });

        expect(
            await key.evaluate((node) => node.scrollWidth <= node.clientWidth)
        ).toBe(true);
    });
});
