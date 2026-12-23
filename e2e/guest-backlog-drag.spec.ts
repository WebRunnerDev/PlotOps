import { expect, type Locator, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

/** Seeded title of FEAT-1: first row of the active Sprint (Sprint 14). */
const SEEDED_TASK_TITLE = "Wire guest sign-in CTA";

/** dnd-kit auto-scrolls while the pointer is this close to an edge. */
const AUTO_SCROLL_EDGE_SHARE = 0.2;

async function openBacklog(page: Page): Promise<Locator> {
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
 * FEAT-1's row sits in the bottom auto-scroll band of the 720 px viewport
 * right after the Backlog loads, at the top of the page: where a Manager
 * picks up a row near the bottom edge. Returns the point on its key text.
 */
async function pressPointInBottomBand(
    page: Page,
    row: Locator
): Promise<{ x: number; y: number }> {
    const key = row.getByText("FEAT-1", { exact: true });
    await key.hover();
    const box = await key.boundingBox();
    const viewport = page.viewportSize();
    if (!box || !viewport) throw new Error("FEAT-1 key has no bounding box");
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(
        point.y,
        "the row is in the bottom auto-scroll band"
    ).toBeGreaterThan(viewport.height * (1 - AUTO_SCROLL_EDGE_SHARE));
    return point;
}

async function scrollTop(page: Page): Promise<number> {
    return page.evaluate(() => globalThis.scrollY);
}

function sprintSection(page: Page, name: RegExp): Locator {
    return page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name }) });
}

test.describe("Backlog drag near the viewport edge (BUG-208)", () => {
    test("a row dropped where it was picked up stays in its Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const row = page.locator("tr", { has: title });
        const { x, y } = await pressPointInBottomBand(page, row);
        const startScroll = await scrollTop(page);

        // Past the 6 px activation distance and back, as a Manager who
        // changes their mind; then hold still where the drag began.
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 10, y + 10, { steps: 4 });
        await page.mouse.move(x, y, { steps: 4 });
        await expect(row).toHaveClass(/opacity-40/);
        // Holding still is the gesture: auto-scroll would run meanwhile.
        await page.waitForTimeout(800);
        const heldScroll = await scrollTop(page);
        await page.mouse.up();

        await expect(row).not.toHaveClass(/opacity-40/);
        await expect(
            sprintSection(page, /^Sprint 14/).getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            })
        ).toBeVisible();
        await expect(
            sprintSection(page, /^Sprint 15/).getByRole("button", {
                exact: true,
                name: SEEDED_TASK_TITLE,
            })
        ).toHaveCount(0);
        expect(heldScroll, "the page did not scroll").toBe(startScroll);
    });

    test("a row dragged on toward the bottom edge scrolls the page", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const row = page.locator("tr", { has: title });
        const { x, y } = await pressPointInBottomBand(page, row);
        const startScroll = await scrollTop(page);
        const viewport = page.viewportSize();
        if (!viewport) throw new Error("no viewport");

        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, viewport.height - 8, { steps: 8 });
        await expect(row).toHaveClass(/opacity-40/);

        await expect
            .poll(() => scrollTop(page), { timeout: 5000 })
            .toBeGreaterThan(startScroll);
        await page.keyboard.press("Escape");
        await page.mouse.up();
    });
});

test.describe("Backlog row content during a drag (BUG-208)", () => {
    test("the title the press started on stays in the page while it is dragged", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const row = page.locator("tr", { has: title });
        await title.hover();
        const box = await title.boundingBox();
        if (!box) throw new Error("title has no bounding box");
        const handle = await title.elementHandle();
        if (!handle) throw new Error("title has no element");

        const x = box.x + 5;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 20, y - 30, { steps: 4 });
        await expect(row).toHaveClass(/opacity-40/);

        expect(await handle.evaluate((node) => node.isConnected)).toBe(true);
        await page.keyboard.press("Escape");
        await page.mouse.up();
    });

    test("releasing a drag back over its title doesn't open the Task", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const row = page.locator("tr", { has: title });
        await title.hover();
        const box = await title.boundingBox();
        if (!box) throw new Error("title has no bounding box");

        const x = box.x + 5;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 20, y - 30, { steps: 4 });
        await expect(row).toHaveClass(/opacity-40/);
        await page.mouse.move(x, y, { steps: 4 });
        await page.mouse.up();

        await expect(row).not.toHaveClass(/opacity-40/);
        // Give a wrongly opened drawer time to put ?task= in the URL.
        await page.waitForTimeout(500);
        await expect(page).not.toHaveURL(/[?&]task=/);
    });
});
