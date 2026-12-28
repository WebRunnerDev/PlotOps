import {
    test as base,
    type BrowserContext,
    expect,
    type Page,
    type Route,
} from "@playwright/test";

import { boardCard, enterGuestDemo } from "./helpers/guest-watch";
import { afterNextPaint } from "./helpers/settle";

const EDITOR_CHUNK = /\/assets\/rich-text-editor-[^/]+\.js$/;
const DIFF_CHUNK = /\/assets\/pr-diff-dialog-[^/]+\.js$/;
const SEED_CHUNK = /\/assets\/guest-demo-seed-[^/]+\.js$/;
const CICD_CHUNK = /\/assets\/ci-cd-[^/]+\.js$/;
const PALETTE_CHUNK = /\/assets\/command-palette-body-[^/]+\.js$/;
const DRAWER_CHUNK = /\/assets\/task-drawer-[^/]+\.js$/;

const CHUNK_FAILED_TEXT = "Couldn't load this part of PlotOps";

/** Marks a tab that already has the copied Guest Session. */
const GUEST_SESSION_COPIED = "e2e-guest-session-copied";

const test = base.extend<{
    /**
     * Starts the demo in `page` and returns a blank page of the same Guest
     * Session in a new browser context: no chunk the demo has loaded is
     * cached there. Not a reload or a second tab: WebKit serves a chunk the
     * context has loaded from its memory cache, past `page.route` (BUG-353).
     * The context gets the config's `use` options (baseURL, device, locale)
     * as `page` does, and closes when the test ends.
     */
    demoInNewContext: () => Promise<Page>;
}>({
    demoInNewContext: async ({ browser, page }, use) => {
        const contexts: BrowserContext[] = [];
        await use(async () => {
            await enterGuestDemo(page);
            // The Guest Session lives in the tab's sessionStorage: carry all
            // of it.
            const guestSession = await page.evaluate(() =>
                Object.entries(sessionStorage)
            );
            const context = await browser.newContext();
            contexts.push(context);
            const tab = await context.newPage();
            // Init scripts rerun on every navigation: copy once, so a reload
            // keeps the state the tab has made since.
            await tab.addInitScript(
                ({ entries, marker }) => {
                    if (sessionStorage.getItem(marker) !== null) return;
                    for (const [key, value] of entries) {
                        sessionStorage.setItem(key, value);
                    }
                    sessionStorage.setItem(marker, "1");
                },
                { entries: guestSession, marker: GUEST_SESSION_COPIED }
            );
            return tab;
        });
        for (const context of contexts) await context.close();
    },
});

function countRequests(page: Page, chunk: RegExp): () => number {
    let count = 0;
    page.on("request", (request) => {
        if (chunk.test(request.url())) count += 1;
    });
    return () => count;
}

/** Opens /notifications in `tab`: no Board there has brought the drawer's code. */
async function openNotifications(tab: Page): Promise<void> {
    await tab.goto("/notifications");
    await expect(tab.getByTestId("notifications-search")).toBeVisible({
        timeout: 30_000,
    });
}

async function openTask(page: Page, taskKey: string) {
    await boardCard(page, taskKey).click();
    await expect(page.getByTestId("task-github-panel")).toBeVisible({
        timeout: 30_000,
    });
}

async function peekTask(page: Page, taskKey: string) {
    await page
        .getByTestId("notification-item")
        .filter({ hasText: taskKey })
        .first()
        .getByRole("button", { name: new RegExp(taskKey) })
        .click();
}

test.describe("Lazy editor, diff and route chunks", () => {
    test("the landing page does not download the editor; a Task renders it", async ({
        page,
    }) => {
        const editorRequests: string[] = [];
        page.on("request", (request) => {
            if (EDITOR_CHUNK.test(request.url())) {
                editorRequests.push(request.url());
            }
        });

        await page.goto("/");
        await page.waitForLoadState("networkidle");
        expect(editorRequests).toEqual([]);

        await enterGuestDemo(page);
        await openTask(page, "FEAT-1");
        await expect(
            page.getByRole("textbox", { name: "Description" })
        ).toBeVisible({ timeout: 30_000 });
        expect(editorRequests.length).toBeGreaterThan(0);
    });

    test("a failed editor chunk shows a reload prompt; the drawer keeps working", async ({
        page,
    }) => {
        await page.route(EDITOR_CHUNK, (route) => route.abort());

        await enterGuestDemo(page);
        await openTask(page, "FEAT-1");

        const prompt = page
            .getByRole("alert")
            .filter({ hasText: CHUNK_FAILED_TEXT })
            .first();
        await expect(prompt).toBeVisible({ timeout: 15_000 });
        await expect(
            prompt.getByRole("button", { name: "Reload page" })
        ).toBeVisible();
        // Any editor, editable or not, is contenteditable.
        await expect(page.locator("[contenteditable]")).toHaveCount(0);
    });

    test("the diff dialog frame opens while the viewer chunk is in flight", async ({
        page,
    }) => {
        // Hold the viewer chunk until the frame has been asserted.
        const heldRequests: Route[] = [];
        await page.route(DIFF_CHUNK, (route) => {
            heldRequests.push(route);
        });

        await enterGuestDemo(page);
        await openTask(page, "FEAT-2");
        await page
            .getByTestId("task-github-panel")
            .getByRole("button", { name: "plotops-demo/web actions" })
            .click();
        await page.getByRole("menuitem", { exact: true, name: "Diff" }).click();

        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("#43");
        await expect(
            dialog.getByRole("status").filter({ hasText: "Loading diff" })
        ).toBeVisible();

        expect(heldRequests.length).toBeGreaterThan(0);
        // ~325 KB; over 900 KB means all 190 highlight.js grammars are back
        // (config/vite-diff-languages.ts).
        const response = await page.request.get(
            heldRequests[0]!.request().url()
        );
        const chunk = await response.body();
        expect(chunk.byteLength).toBeLessThan(500_000);
        for (const route of heldRequests) await route.continue();
        await page.unroute(DIFF_CHUNK);
        await expect(
            dialog.getByRole("button", { name: "Split view" })
        ).toBeVisible({ timeout: 15_000 });
        await expect(dialog.locator(".hljs-keyword").first()).toBeVisible();
    });

    test("a stale route chunk reloads the page once, then shows a reload prompt", async ({
        page,
    }) => {
        await page.route(CICD_CHUNK, (route) => route.abort());
        await enterGuestDemo(page);

        let reloads = 0;
        page.on("load", () => {
            reloads += 1;
        });

        await page
            .getByRole("link", { exact: true, name: "CI/CD" })
            .first()
            .click();

        await expect(
            page.getByRole("alert").filter({ hasText: CHUNK_FAILED_TEXT })
        ).toBeVisible({ timeout: 30_000 });
        expect(reloads).toBe(1);
    });

    test("a failed demo seed chunk shows a reload prompt; the demo starts on the next try", async ({
        page,
    }) => {
        await page.route(SEED_CHUNK, (route) => route.abort());
        await page.goto("/sign-in");
        await page.getByTestId("guest-try-demo").click();

        await expect(page.getByRole("alert")).toContainText(CHUNK_FAILED_TEXT);
        await expect(
            page.getByRole("button", { name: "Reload page" })
        ).toBeVisible();
        await expect(page).toHaveURL(/\/sign-in/);

        await page.unroute(SEED_CHUNK);
        await page.getByTestId("guest-try-demo").click();
        await expect(boardCard(page, "FEAT-1")).toBeVisible({
            timeout: 30_000,
        });
    });

    test("leaving sign-in while the demo loads does not start it", async ({
        page,
    }) => {
        const heldRequests: Route[] = [];
        await page.route(SEED_CHUNK, (route) => {
            heldRequests.push(route);
        });
        await page.goto("/sign-in");
        await page.getByTestId("guest-try-demo").click();
        await expect.poll(() => heldRequests.length).toBeGreaterThan(0);
        await page.getByRole("link", { name: "Create account" }).click();
        // The URL changes first; the sign-in form leaves with this heading.
        await expect(
            page.getByRole("heading", { name: "Create your PlotOps account" })
        ).toBeVisible();

        for (const route of heldRequests) await route.continue();
        // A started demo writes its Session and leaves for its Board once the
        // seed chunk has loaded.
        for (const route of heldRequests) {
            const response = await route.request().response();
            await response?.finished();
        }
        await afterNextPaint(page);

        await expect(page).toHaveURL(/\/sign-up/);
        expect(
            await page.evaluate(() =>
                sessionStorage.getItem("plotops_guest_session")
            )
        ).toBeNull();
    });

    test("Reset demo reports success once the seed has loaded", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await page.getByRole("button", { name: "Account menu" }).click();
        await page.getByRole("menuitem", { name: "Reset demo" }).click();

        await expect(
            page.getByText("Demo reset to the clean seed.")
        ).toBeVisible();
        await expect(boardCard(page, "FEAT-1")).toBeVisible();
    });

    test("Reset demo says so when the seed cannot be loaded", async ({
        demoInNewContext,
        page,
    }) => {
        // A new context has not loaded the seed the demo started from.
        const tab = await demoInNewContext();
        await tab.route(SEED_CHUNK, (route) => route.abort());
        await tab.goto(page.url());
        await expect(boardCard(tab, "FEAT-1")).toBeVisible({
            timeout: 30_000,
        });
        await tab.getByRole("button", { name: "Account menu" }).click();
        await tab.getByRole("menuitem", { name: "Reset demo" }).click();

        await expect(tab.getByText("Couldn't reset the demo")).toBeVisible();
        await expect(
            tab.getByRole("button", { name: "Reload page" })
        ).toBeVisible();
        await expect(boardCard(tab, "FEAT-1")).toBeVisible();
    });

    test("the command palette's code downloads on its first open", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const paletteRequests = countRequests(page, PALETTE_CHUNK);
        await page.waitForLoadState("networkidle");
        expect(paletteRequests()).toBe(0);

        await page.keyboard.press("ControlOrMeta+k");

        const palette = page.getByRole("dialog", { name: "Command palette" });
        await expect(palette.getByRole("combobox")).toBeVisible({
            timeout: 15_000,
        });
        expect(paletteRequests()).toBeGreaterThan(0);
    });

    test("a failed command palette chunk shows a reload prompt in the palette", async ({
        page,
    }) => {
        await page.route(PALETTE_CHUNK, (route) => route.abort());
        await enterGuestDemo(page);

        await page.keyboard.press("ControlOrMeta+k");

        const palette = page.getByRole("dialog", { name: "Command palette" });
        await expect(palette.getByRole("alert")).toContainText(
            CHUNK_FAILED_TEXT,
            { timeout: 15_000 }
        );
        await page.keyboard.press("Escape");
        await expect(palette).toBeHidden();
    });

    test("a page without a Board downloads the Task drawer on the first peek", async ({
        demoInNewContext,
    }) => {
        const tab = await demoInNewContext();
        // Counted from before the page loads: a download at load is not the
        // peek's.
        const drawerRequests = countRequests(tab, DRAWER_CHUNK);
        await openNotifications(tab);
        await tab.waitForLoadState("networkidle");
        expect(drawerRequests()).toBe(0);

        await peekTask(tab, "FEAT-2");

        await expect(tab.locator("#task-title")).toHaveValue(
            "Mock CI builds for guest session",
            { timeout: 15_000 }
        );
        expect(drawerRequests()).toBeGreaterThan(0);
    });

    test("the first peek shows a loading panel while the Task drawer downloads", async ({
        demoInNewContext,
    }) => {
        const tab = await demoInNewContext();
        await openNotifications(tab);
        const heldRequests: Route[] = [];
        await tab.route(DRAWER_CHUNK, (route) => {
            heldRequests.push(route);
        });

        await peekTask(tab, "FEAT-2");

        await expect(
            tab.getByRole("status", { name: "Loading" })
        ).toBeVisible();
        await expect.poll(() => heldRequests.length).toBeGreaterThan(0);
        for (const route of heldRequests) await route.continue();
        await tab.unroute(DRAWER_CHUNK);
        await expect(tab.locator("#task-title")).toHaveValue(
            "Mock CI builds for guest session",
            { timeout: 15_000 }
        );
        await expect(tab.getByRole("status", { name: "Loading" })).toHaveCount(
            0
        );
    });

    test("a failed Task drawer chunk on peek shows a reload prompt that closes", async ({
        demoInNewContext,
    }) => {
        const tab = await demoInNewContext();
        await openNotifications(tab);
        await tab.route(DRAWER_CHUNK, (route) => route.abort());

        await peekTask(tab, "FEAT-2");

        const prompt = tab
            .getByRole("alert")
            .filter({ hasText: CHUNK_FAILED_TEXT });
        await expect(prompt).toBeVisible({ timeout: 15_000 });
        await tab.getByRole("button", { exact: true, name: "Close" }).click();
        await expect(prompt).toBeHidden();
    });
});
