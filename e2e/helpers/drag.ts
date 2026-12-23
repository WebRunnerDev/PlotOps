import { expect, type Locator, type Page } from "@playwright/test";

import { enterGuestDemo } from "./guest-watch";

/** Seeded title of FEAT-1: first row of the active Sprint (Sprint 14). */
export const SEEDED_TASK_TITLE = "Wire guest sign-in CTA";

/** dnd-kit's live region: what a screen reader hears during a drag. */
export function dragLiveRegion(page: Page): Locator {
    return page.locator('[id^="DndLiveRegion"]');
}

/**
 * Enters Guest Mode and opens the demo Board's Backlog. Returns FEAT-1's
 * title button once it is visible.
 */
export async function openBacklog(page: Page): Promise<Locator> {
    await enterGuestDemo(page);
    const url = new URL(page.url());
    url.pathname = url.pathname.replace(/(\/boards\/[^/]+).*$/, "$1/backlog");
    await page.goto(`${url.pathname}${url.search}`);
    const title = page.getByRole("button", {
        exact: true,
        name: SEEDED_TASK_TITLE,
    });
    await expect(title).toBeVisible({ timeout: 30_000 });
    return title;
}

/**
 * Space on the focused handle, then the page's next task: dnd-kit listens
 * for the drag's own keys from a `setTimeout(0)` after pick-up, so a key
 * pressed at once would be lost (no person is that fast).
 */
export async function pickUp(page: Page, name: string): Promise<void> {
    await page.keyboard.press("Space");
    await expect(dragLiveRegion(page)).toContainText(`Picked up ${name}`);
    await page.evaluate(
        () =>
            new Promise((resolve) => {
                setTimeout(resolve, 0);
            })
    );
}

/** A Backlog Sprint section by its heading. */
export function sprintSection(page: Page, name: RegExp): Locator {
    return page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name }) });
}
