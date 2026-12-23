import { expect, type Locator, type Page, test } from "@playwright/test";

import { dragLiveRegion, pickUp } from "./helpers/drag";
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

/** A card's select checkbox, by its Task key. */
function selectCheckbox(page: Page, taskKey: string): Locator {
    return page.getByRole("checkbox", {
        exact: true,
        name: `Select task ${taskKey}`,
    });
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
            `Moving ${first} over ${second}`
        );
        await page.keyboard.press("Space");
        await expect(dragLiveRegion(page)).toContainText(
            `Dropped ${first} on ${second}`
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
        await expect(dragLiveRegion(page)).toContainText(
            `Moving ${first} over`
        );
        await page.keyboard.press("Escape");
        await expect(dragLiveRegion(page)).toContainText(
            `Cancelled moving ${first}.`
        );

        // Read once the cards have slid back: their order is by position.
        await expect.poll(() => cardKeys(column)).toEqual(before);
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
            /^To pick up a status, press Space\. Move it with the left and right arrow keys/
        );
        await expect(handle).not.toHaveAccessibleDescription(/Enter opens/);
        await handle.focus();
        await pickUp(page, "status");
        await page.keyboard.press("ArrowRight");
        await expect(dragLiveRegion(page)).toContainText("over status");
        await page.keyboard.press("Space");
        await expect(dragLiveRegion(page)).toContainText("Dropped status");

        await expect
            .poll(() => columnIds(page))
            .toEqual([second, first, ...before.slice(2)]);
    });

    test("a card taken down and back up is said to be back at the start", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        await boardCard(page, GUEST_SEEDED_TASK_KEY).focus();
        await pickUp(page, GUEST_SEEDED_TASK_KEY);
        await page.keyboard.press("ArrowDown");
        await expect(dragLiveRegion(page)).toContainText(
            `Moving ${GUEST_SEEDED_TASK_KEY} over`
        );
        await page.keyboard.press("ArrowUp");

        await expect(dragLiveRegion(page)).toContainText(
            `Moving ${GUEST_SEEDED_TASK_KEY}: back at the start.`
        );
        await page.keyboard.press("Escape");
    });

    test("a card dropped from the keyboard in the next column keeps focus on its open button", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const card = boardCard(page, GUEST_SEEDED_TASK_KEY);
        const columnOf = () =>
            card.evaluate(
                (button) =>
                    button.closest<HTMLElement>("section[data-column-id]")
                        ?.dataset.columnId
            );
        const startColumn = await columnOf();

        await card.focus();
        await pickUp(page, GUEST_SEEDED_TASK_KEY);
        await page.keyboard.press("ArrowRight");
        await expect(dragLiveRegion(page)).toContainText(
            `Moving ${GUEST_SEEDED_TASK_KEY} over`
        );
        await page.keyboard.press("Space");
        await expect(dragLiveRegion(page)).toContainText(
            `Dropped ${GUEST_SEEDED_TASK_KEY}`
        );

        await expect.poll(columnOf).not.toBe(startColumn);
        await expect(card).toBeFocused();
    });

    test("a status moved from the keyboard keeps focus on its handle", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const [first] = await columnIds(page);
        if (!first) throw new Error("no column");
        const handle = page
            .locator(`section[data-column-id="${first}"]`)
            .getByRole("button", { name: "Drag to reorder status" });

        await handle.focus();
        await pickUp(page, "status");
        await page.keyboard.press("ArrowRight");
        await expect(dragLiveRegion(page)).toContainText("over status");
        await page.keyboard.press("Space");
        await expect(dragLiveRegion(page)).toContainText("Dropped status");

        await expect.poll(() => columnIds(page)).toContain(first);
        await expect
            .poll(async () => {
                const ids = await columnIds(page);
                return ids.indexOf(first);
            })
            .toBe(1);
        await expect(handle).toBeFocused();
    });
});

test.describe("Board selection while a drag is cancelled (TASK-255)", () => {
    test("Escape that cancels a keyboard drag keeps the selected cards selected", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await selectCheckbox(page, "FEAT-2").focus();
        await page.keyboard.press("Space");
        await expect(selectCheckbox(page, "FEAT-2")).toBeChecked();

        await boardCard(page, GUEST_SEEDED_TASK_KEY).focus();
        await pickUp(page, GUEST_SEEDED_TASK_KEY);
        await page.keyboard.press("Escape");
        await expect(dragLiveRegion(page)).toContainText(
            `Cancelled moving ${GUEST_SEEDED_TASK_KEY}.`
        );

        await expect(selectCheckbox(page, "FEAT-2")).toBeChecked();
    });

    test("Escape that cancels a mouse drag keeps the selected cards selected", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await selectCheckbox(page, "FEAT-2").focus();
        await page.keyboard.press("Space");
        await expect(selectCheckbox(page, "FEAT-2")).toBeChecked();

        // Hover waits for the card to hold still: the Board animates in.
        const card = boardCard(page, GUEST_SEEDED_TASK_KEY);
        await card.hover();
        const box = await card.boundingBox();
        if (!box) throw new Error("FEAT-1 card has no bounding box");
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 30, y + 30, { steps: 5 });
        await expect(dragLiveRegion(page)).toContainText(
            `Picked up ${GUEST_SEEDED_TASK_KEY}`
        );
        await page.keyboard.press("Escape");
        await page.mouse.up();
        await expect(dragLiveRegion(page)).toContainText(
            `Cancelled moving ${GUEST_SEEDED_TASK_KEY}.`
        );

        await expect(selectCheckbox(page, "FEAT-2")).toBeChecked();
    });

    test("Escape with no drag still clears the selection", async ({ page }) => {
        await enterGuestDemo(page);
        await selectCheckbox(page, "FEAT-2").focus();
        await page.keyboard.press("Space");
        await expect(selectCheckbox(page, "FEAT-2")).toBeChecked();

        await page.keyboard.press("Escape");

        await expect(selectCheckbox(page, "FEAT-2")).not.toBeChecked();
    });
});
