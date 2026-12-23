import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    boardCard,
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
} from "./helpers/guest-watch";

/** The Task keys of a column's cards, top to bottom. */
async function cardKeys(column: Locator): Promise<string[]> {
    const names = await column
        .locator("[data-task-card-open]")
        .evaluateAll((buttons) =>
            buttons
                .map((button) => ({
                    name: button.getAttribute("aria-label") ?? "",
                    top: button.getBoundingClientRect().top,
                }))
                .toSorted((a, b) => a.top - b.top)
                .map(({ name }) => name)
        );
    return names.map((name) => name.split(":")[0] ?? name);
}

async function columnIds(page: Page): Promise<string[]> {
    return page
        .locator("section[data-column-id]")
        .evaluateAll((sections) =>
            sections
                .toSorted(
                    (a, b) =>
                        a.getBoundingClientRect().left -
                        b.getBoundingClientRect().left
                )
                .map((section) => section.dataset.columnId ?? "")
        );
}

/** dnd-kit's live region: what a screen reader hears during a drag. */
function dragLiveRegion(page: Page): Locator {
    return page.locator('[id^="DndLiveRegion"]');
}

/**
 * Space on the focused handle, then the page's next task: dnd-kit listens
 * for the drag's own keys from a `setTimeout(0)` after pick-up, so a key
 * pressed at once would be lost (no person is that fast).
 */
async function pickUp(page: Page, name: string): Promise<void> {
    await page.keyboard.press("Space");
    await expect(dragLiveRegion(page)).toContainText(`Picked up ${name}`);
    await page.evaluate(
        () =>
            new Promise((resolve) => {
                setTimeout(resolve, 0);
            })
    );
}

test.describe("Board drag from the keyboard (TASK-255)", () => {
    test("Space, ArrowDown, Space moves a card below the next one in its column", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const column = page.locator("section[data-column-id]", {
            has: boardCard(page, GUEST_SEEDED_TASK_KEY),
        });
        const before = await cardKeys(column);
        expect(before.length, "the column has two cards").toBeGreaterThan(1);
        const [first, second] = before;
        if (!first || !second) throw new Error("no two cards");

        await boardCard(page, first).focus();
        await pickUp(page, first);
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText(
            `${first} is over ${second}`
        );
        await page.keyboard.press("Space");
        await expect(dragLiveRegion(page)).toContainText(
            `${first} was dropped on ${second}`
        );

        await expect
            .poll(() => cardKeys(column))
            .toEqual([second, first, ...before.slice(2)]);
        await expect(page).not.toHaveURL(/[?&]task=/);
    });

    test("Escape puts a card picked up from the keyboard back", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const column = page.locator("section[data-column-id]", {
            has: boardCard(page, GUEST_SEEDED_TASK_KEY),
        });
        const before = await cardKeys(column);
        const [first] = before;
        if (!first) throw new Error("no card");

        await boardCard(page, first).focus();
        await pickUp(page, first);
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText(`${first} is over`);
        await page.keyboard.press("Escape");
        await expect(dragLiveRegion(page)).toContainText(
            `Moving ${first} was cancelled.`
        );

        expect(await cardKeys(column)).toEqual(before);
    });

    test("Space, ArrowRight, Space on a column's handle moves the column right", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const before = await columnIds(page);
        expect(before.length, "the Board has two columns").toBeGreaterThan(1);
        const [first, second] = before;
        if (!first || !second) throw new Error("no two columns");

        const handle = page
            .locator(`section[data-column-id="${first}"]`)
            .getByRole("button", { name: "Drag to reorder status" });
        await expect(handle).toHaveAccessibleDescription(
            /To pick up a task or a status, press Space/
        );
        await handle.focus();
        await pickUp(page, "status");
        await page.keyboard.press("ArrowRight");
        await expect(dragLiveRegion(page)).toContainText("is over status");
        await page.keyboard.press("Space");
        await expect(dragLiveRegion(page)).toContainText("was dropped on");

        await expect
            .poll(() => columnIds(page))
            .toEqual([second, first, ...before.slice(2)]);
    });
});
