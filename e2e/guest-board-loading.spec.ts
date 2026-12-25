import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    boardCard,
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
} from "./helpers/guest-watch";

// Headless Chromium hides scrollbars, and then a missing one goes unseen: the
// Board's horizontal scrollbar takes its height from the columns.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

/** A column's place in the page content, and its header's height. */
async function columnGeometry(page: Page, column: Locator) {
    const content = await page.locator("main").boundingBox();
    const box = await column.boundingBox();
    const header = await column.locator(":scope > *").first().boundingBox();
    if (!content || !box || !header) throw new Error("The column has no box");
    return {
        bottomGap: Math.round(
            content.y + content.height - (box.y + box.height)
        ),
        headerHeight: Math.round(header.height),
        left: Math.round(box.x),
        // From the content's top: the offline notice above it moves the page.
        top: Math.round(box.y - content.y),
        width: Math.round(box.width),
    };
}

/**
 * Reloads the Board with every query paused, as with no network: the page
 * then holds its skeleton. The network itself stays up, so chunks load.
 * TanStack Query starts online and learns the state only from the window's
 * `offline` event, so it gets one as soon as it listens.
 */
async function reloadWithQueriesPaused(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const add = globalThis.addEventListener.bind(globalThis);
        globalThis.addEventListener = (
            ...parameters: Parameters<typeof add>
        ) => {
            add(...parameters);
            if (parameters[0] === "offline") {
                globalThis.dispatchEvent(new Event("offline"));
            }
        };
    });
    await page.reload();
}

/** The first column of the skeleton, then of the Board loaded in its place. */
async function skeletonThenLoaded(page: Page) {
    await enterGuestDemo(page);
    await reloadWithQueriesPaused(page);
    await expect(page.getByTestId("board-loading")).toBeVisible();
    const skeleton = await columnGeometry(
        page,
        page.getByTestId("board-loading-column").first()
    );

    await page.evaluate(() => {
        globalThis.dispatchEvent(new Event("online"));
    });
    await expect(boardCard(page, GUEST_SEEDED_TASK_KEY)).toBeVisible();
    const loaded = await columnGeometry(
        page,
        page.locator("[data-column-id]").first()
    );
    return { loaded, skeleton };
}

test.describe("Board loading skeleton", () => {
    test("its columns stand where the loaded ones do on a desktop", async ({
        page,
    }) => {
        await page.setViewportSize({ height: 900, width: 1440 });

        const { loaded, skeleton } = await skeletonThenLoaded(page);

        expect(skeleton).toEqual(loaded);
    });

    test("its columns keep the loaded ones' side, width and bottom at 375 px", async ({
        page,
    }) => {
        await page.setViewportSize({ height: 740, width: 375 });

        const { loaded, skeleton } = await skeletonThenLoaded(page);

        // Not the top: on a phone the Board's header wraps by its Sprint and
        // branch names, which the skeleton cannot know.
        expect({ ...skeleton, top: undefined }).toEqual({
            ...loaded,
            top: undefined,
        });
    });

    test.describe("in Russian", () => {
        test.use({ locale: "ru-RU" });

        test("its columns stand where the loaded ones do when the toolbar wraps", async ({
            page,
        }) => {
            await page.setViewportSize({ height: 900, width: 1280 });

            const { loaded, skeleton } = await skeletonThenLoaded(page);

            await expect(page.locator("html")).toHaveAttribute("lang", "ru");
            expect(skeleton).toEqual(loaded);
        });
    });
});
