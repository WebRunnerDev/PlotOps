import { expect, type Page, test } from "@playwright/test";

import { enterGuestDemo, GUEST_SEEDED_TASK_KEY } from "./helpers/guest-watch";

/** The Backlog route's own code chunk (TanStack Router code splitting). */
const BACKLOG_CHUNK = /\/assets\/backlog-[\w-]+\.js$/;

function countRequests(page: Page, chunk: RegExp): () => number {
    let count = 0;
    page.on("request", (request) => {
        if (chunk.test(request.url())) count += 1;
    });
    return () => count;
}

test.describe("Routes load on intent (TASK-213)", () => {
    test("hovering the Backlog link downloads its code before the click", async ({
        page,
    }) => {
        const backlog = countRequests(page, BACKLOG_CHUNK);
        await enterGuestDemo(page);
        const link = page
            .getByRole("navigation", { name: "Project sections" })
            .getByRole("link", { name: "Backlog" });
        expect(backlog()).toBe(0);

        await link.hover();

        await expect.poll(backlog, { timeout: 5000 }).toBeGreaterThan(0);
    });

    test("the Backlog opens after a hover with its Tasks", async ({ page }) => {
        await enterGuestDemo(page);
        const link = page
            .getByRole("navigation", { name: "Project sections" })
            .getByRole("link", { name: "Backlog" });

        await link.hover();
        await link.click();

        await expect(page).toHaveURL(/\/backlog/);
        // A table row: only the Backlog has one. The key's text alone also
        // matches the phone list, hidden here, and the Board's card while it
        // is still on screen.
        await expect(
            page.getByRole("row").filter({
                has: page.getByText(GUEST_SEEDED_TASK_KEY, { exact: true }),
            })
        ).toBeVisible({
            timeout: 15_000,
        });
    });
});
