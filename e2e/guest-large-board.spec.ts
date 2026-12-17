import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    boardCard,
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
} from "./helpers/guest-watch";

const CARD_COUNT = 150;
const FIRST_KEY = "LOAD-1";
const LAST_KEY = `LOAD-${CARD_COUNT}`;

/** Cards mounted on the whole Board: every card has one open button. */
function mountedCards(page: Page): Locator {
    return page.locator("[data-task-card-open]");
}

/** Guest demo whose first column also holds LOAD-1…LOAD-150, copies of FEAT-1. */
async function openLargeBoard(page: Page): Promise<void> {
    await enterGuestDemo(page);
    await page.evaluate(
        ({ count, seededKey }) => {
            const storageKey = "plotops_guest_session";
            const session = JSON.parse(
                sessionStorage.getItem(storageKey) ?? ""
            ) as { sandbox: { tasks: Array<Record<string, unknown>> } };
            const seeded = session.sandbox.tasks.find(
                (task) => task.key === seededKey
            );
            for (let index = 1; index <= count; index++) {
                session.sandbox.tasks.push({
                    ...seeded,
                    id: `c0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
                    key: `LOAD-${index}`,
                    position: 1000 + index,
                    status: "todo",
                    title: `Load card ${index}`,
                });
            }
            sessionStorage.setItem(storageKey, JSON.stringify(session));
        },
        { count: CARD_COUNT, seededKey: GUEST_SEEDED_TASK_KEY }
    );
    await page.reload();
    await expect(boardCard(page, FIRST_KEY)).toBeVisible({ timeout: 30_000 });
}

/** Scroll the first column to its end; card heights settle as they mount. */
async function scrollFirstColumnToEnd(page: Page): Promise<void> {
    const list = page.locator('[data-column-id="todo"] .overflow-y-auto');
    await expect(async () => {
        await list.evaluate((element) => {
            element.scrollTop = element.scrollHeight;
        });
        await expect(boardCard(page, LAST_KEY)).toBeInViewport({
            timeout: 500,
        });
    }).toPass({ timeout: 15_000 });
}

test.describe("Board with many Tasks in a column", () => {
    test("mounts only the cards near the visible part of the column", async ({
        page,
    }) => {
        await openLargeBoard(page);

        expect(await mountedCards(page).count()).toBeLessThan(40);
        await expect(boardCard(page, LAST_KEY)).toHaveCount(0);
    });

    test("shows the last card after scrolling to the end", async ({ page }) => {
        await openLargeBoard(page);

        await scrollFirstColumnToEnd(page);

        expect(await mountedCards(page).count()).toBeLessThan(40);
        await expect(boardCard(page, FIRST_KEY)).toHaveCount(0);
    });

    test("a card dragged while its column scrolls far away still drops into another column", async ({
        page,
    }) => {
        await openLargeBoard(page);
        const card = boardCard(page, FIRST_KEY);
        const cardBox = page.locator("[data-index]").filter({ has: card });
        const target = page.locator('[data-column-id="in_review"]');
        await card.hover();
        const from = await cardBox.boundingBox();
        const to = await target.boundingBox();
        if (!from || !to) throw new Error("The card or column has no box");

        // By the card's bottom edge: a press on the title would also focus it,
        // and a focused card stays mounted for that reason alone.
        const grab = {
            x: from.x + from.width / 2,
            y: from.y + from.height - 4,
        };
        await page.mouse.move(grab.x, grab.y);
        await page.mouse.down();
        await page.mouse.move(grab.x + 20, grab.y + 20, { steps: 4 });
        await expect(card).not.toBeFocused();
        await scrollFirstColumnToEnd(page);
        await page.mouse.move(to.x + to.width / 2, to.y + to.height - 120, {
            steps: 8,
        });
        await page.mouse.up();

        await expect(
            target.getByRole("button", { name: new RegExp(`^${FIRST_KEY}: `) })
        ).toBeVisible();
    });

    test("Tab goes on from the focused card after its column scrolls far away", async ({
        page,
    }) => {
        await openLargeBoard(page);
        await boardCard(page, FIRST_KEY).focus();

        await scrollFirstColumnToEnd(page);
        await expect(boardCard(page, FIRST_KEY)).toBeFocused();
        // From a card's open button, Tab first reaches its own PR badge.
        await expect(async () => {
            await page.keyboard.press("Tab");
            await expect(boardCard(page, "LOAD-2")).toBeFocused({
                timeout: 100,
            });
        }).toPass({ intervals: [0], timeout: 5000 });
    });
});
