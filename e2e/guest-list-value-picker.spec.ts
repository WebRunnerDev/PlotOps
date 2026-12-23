import { expect, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";
import { animationsFinished } from "./helpers/settle";

const GUEST_SESSION_KEY = "plotops_guest_session";

/** Adds `count` Labels to the Guest Project, like a Project that has many. */
async function addGuestLabels(page: Page, count: number): Promise<void> {
    await page.evaluate(
        ({ count, key }) => {
            const session = JSON.parse(sessionStorage.getItem(key) ?? "null");
            const [first] = session.sandbox.labels;
            for (let index = 0; index < count; index += 1) {
                session.sandbox.labels.push({
                    ...first,
                    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
                    name: `extra label ${index}`,
                });
            }
            sessionStorage.setItem(key, JSON.stringify(session));
        },
        { count, key: GUEST_SESSION_KEY }
    );
}

async function openListPicker(page: Page, name: string) {
    const url = new URL(page.url());
    url.pathname = url.pathname.replace(/\/boards\/.*$/, "/list");
    await page.goto(url.pathname);
    const trigger = page
        .getByRole("group", { name: "Quick filters" })
        .getByRole("button", { name: new RegExp(`^${name}`) });
    await trigger.click();
    const popover = page.locator('[data-slot="popover-content"]');
    const list = popover.getByRole("list", { name: "Values" });
    await expect(list).toBeVisible();
    // The popover opens with a zoom and a slide: measured before they end,
    // it is a few pixels short of its size (TASK-297).
    await animationsFinished(popover);
    return { list, popover, trigger };
}

test.describe("List value picker size (BUG-352)", () => {
    test.use({ viewport: { height: 800, width: 1280 } });

    test("a short value list fits without a scroll", async ({ page }) => {
        await enterGuestDemo(page);
        const { list } = await openListPicker(page, "Priority");

        const { clientHeight, scrollHeight } = await list.evaluate(
            (element) => ({
                clientHeight: element.clientHeight,
                scrollHeight: element.scrollHeight,
            })
        );
        expect(scrollHeight).toBe(clientHeight);
    });

    test("a value's text is not cut at the bottom", async ({ page }) => {
        await enterGuestDemo(page);
        const { list } = await openListPicker(page, "Priority");

        const urgent = list.locator("label", { hasText: "Urgent" });
        const cut = await urgent.evaluate((label) =>
            [label, ...label.querySelectorAll("*")].some(
                (box) =>
                    getComputedStyle(box).overflow !== "visible" &&
                    box.scrollHeight > box.clientHeight
            )
        );
        expect(cut).toBe(false);
    });

    test("a long value list reaches the screen's bottom below its trigger and scrolls", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await addGuestLabels(page, 40);
        const { list, popover, trigger } = await openListPicker(page, "Label");

        const triggerBox = await trigger.boundingBox();
        const popoverBox = await popover.boundingBox();
        if (!triggerBox || !popoverBox) throw new Error("No layout");
        const viewportHeight = page.viewportSize()?.height ?? 0;
        expect(popoverBox.y).toBeGreaterThanOrEqual(
            triggerBox.y + triggerBox.height
        );
        expect(popoverBox.y + popoverBox.height).toBeLessThanOrEqual(
            viewportHeight
        );
        // Grows to the screen: the collision padding is a few pixels.
        expect(popoverBox.y + popoverBox.height).toBeGreaterThan(
            viewportHeight - 16
        );
        const scrolls = await list.evaluate(
            (element) => element.scrollHeight > element.clientHeight
        );
        expect(scrolls).toBe(true);
    });
});
