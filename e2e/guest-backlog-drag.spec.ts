import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    dragLiveRegion,
    openBacklog,
    SEEDED_TASK_TITLE,
    sprintSection,
} from "./helpers/drag";
import { afterNextPaint } from "./helpers/settle";

/** dnd-kit auto-scrolls while the pointer is this close to an edge. */
const AUTO_SCROLL_EDGE_SHARE = 0.2;

/**
 * Where FEAT-1's key is put before the press: inside the bottom auto-scroll
 * band, with room below it to move toward the edge.
 */
const PRESS_SHARE_OF_VIEWPORT = 0.88;

/** Set here, not taken from the device: the band is a share of it. */
const VIEWPORT = { height: 640, width: 1280 };

async function expectInSprint14(page: Page) {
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
}

/**
 * Puts FEAT-1's key in the bottom auto-scroll band, where a Manager picks
 * up a row near the bottom edge, and returns the point on it. The Backlog
 * reveals its Sprints with an animation, so the row's place is read once it
 * holds still, and the page is scrolled to a computed offset rather than
 * trusted to load with the row there (in CI it did not).
 */
async function pressPointInBottomBand(
    page: Page,
    row: Locator
): Promise<{ x: number; y: number }> {
    const key = row.getByText("FEAT-1", { exact: true });
    const target = VIEWPORT.height * PRESS_SHARE_OF_VIEWPORT;
    const centreY = async () => {
        const box = await key.boundingBox();
        if (!box) throw new Error("FEAT-1 key has no bounding box");
        return box.y + box.height / 2;
    };
    await settled(page, centreY);
    const offset = (await centreY()) - target;
    expect(
        offset,
        "the page is long enough to scroll FEAT-1 to the band"
    ).toBeGreaterThanOrEqual(0);
    const top = (await scrollTop(page)) + offset;
    await page.evaluate((y) => {
        globalThis.scrollTo({ behavior: "instant", top: y });
    }, top);
    await settled(page, centreY);

    const box = await key.boundingBox();
    if (!box) throw new Error("FEAT-1 key has no bounding box");
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(
        point.y,
        "the row is in the bottom auto-scroll band"
    ).toBeGreaterThan(VIEWPORT.height * (1 - AUTO_SCROLL_EDGE_SHARE));
    expect(point.y, "the row has room below it").toBeLessThan(
        VIEWPORT.height - 40
    );
    return point;
}

async function scrollTop(page: Page): Promise<number> {
    return page.evaluate(() => globalThis.scrollY);
}

/** Waits until `read` gives the same value two animation frames apart. */
async function settled(page: Page, read: () => Promise<number>) {
    let last = Number.NaN;
    await expect
        .poll(
            async () => {
                await page.evaluate(
                    () =>
                        new Promise((resolve) => {
                            requestAnimationFrame(() => {
                                requestAnimationFrame(resolve);
                            });
                        })
                );
                const value = await read();
                const same = value === last;
                last = value;
                return same;
            },
            { intervals: [100], timeout: 10_000 }
        )
        .toBe(true);
}

test.describe("Backlog drag near the viewport edge (BUG-208)", () => {
    test.use({ viewport: VIEWPORT });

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
        // Holding still is the gesture: auto-scroll would run meanwhile. The
        // hold is the input under test, not a wait for the page.
        // eslint-disable-next-line no-restricted-properties
        await page.waitForTimeout(800);
        const heldScroll = await scrollTop(page);
        await page.mouse.up();

        await expect(row).not.toHaveClass(/opacity-40/);
        await expectInSprint14(page);
        expect(heldScroll, "the page did not scroll").toBe(startScroll);
    });

    test("a row taken toward the edge until the page scrolls, then back where it was picked up, stays in its Sprint", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const row = page.locator("tr", { has: title });
        const { x, y } = await pressPointInBottomBand(page, row);
        const startScroll = await scrollTop(page);

        // Past the 24 px dead zone toward the bottom edge: the page starts
        // to scroll. Then back to the start spot and hold still.
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 35, { steps: 6 });
        await expect(row).toHaveClass(/opacity-40/);
        await expect
            .poll(() => scrollTop(page), { intervals: [50], timeout: 5000 })
            .toBeGreaterThan(startScroll);
        await page.mouse.move(x, y, { steps: 6 });
        const returnedScroll = await scrollTop(page);
        // The hold is the input under test, as above.
        // eslint-disable-next-line no-restricted-properties
        await page.waitForTimeout(800);
        const heldScroll = await scrollTop(page);
        await page.mouse.up();

        await expect(row).not.toHaveClass(/opacity-40/);
        await expectInSprint14(page);
        expect(
            heldScroll,
            "the page stopped scrolling once the pointer was back"
        ).toBeLessThanOrEqual(returnedScroll + 40);
    });

    test("a row dragged on toward the bottom edge scrolls the page", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const row = page.locator("tr", { has: title });
        const { x, y } = await pressPointInBottomBand(page, row);
        const startScroll = await scrollTop(page);

        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, VIEWPORT.height - 8, { steps: 8 });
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
        // A wrongly opened drawer puts ?task= in the URL by then.
        await afterNextPaint(page);
        await expect(page).not.toHaveURL(/[?&]task=/);
    });
});

test.describe("Backlog drag of a selection", () => {
    test("dragging one of two selected rows to the next Sprint moves both", async ({
        page,
    }) => {
        const title = await openBacklog(page);
        const from = sprintSection(page, /^Sprint 14/);
        const to = sprintSection(page, /^Sprint 15/);
        for (const key of ["FEAT-1", "FEAT-2"]) {
            await from
                .locator("tr", {
                    has: page.getByText(key, { exact: true }),
                })
                .getByRole("checkbox")
                .check();
        }

        await title.hover();
        await page.mouse.down();
        await to.locator("tbody tr").first().hover();
        await expect(dragLiveRegion(page)).toContainText(
            "Moving FEAT-1 and 1 more over Sprint “Sprint 15"
        );
        await page.mouse.up();

        for (const key of ["FEAT-1", "FEAT-2"]) {
            await expect(
                to.locator("tr", { has: page.getByText(key, { exact: true }) })
            ).toBeVisible();
            await expect(
                from.locator("tr", {
                    has: page.getByText(key, { exact: true }),
                })
            ).toHaveCount(0);
        }
    });
});
