import { expect, type Page, type Route, test } from "@playwright/test";

import { boardCard, enterGuestDemo } from "./helpers/guest-watch";

const EDITOR_CHUNK = /\/assets\/rich-text-editor-[^/]+\.js$/;
const DIFF_CHUNK = /\/assets\/pr-diff-dialog-[^/]+\.js$/;
const SEED_CHUNK = /\/assets\/guest-demo-seed-[^/]+\.js$/;
const CICD_CHUNK = /\/assets\/ci-cd-[^/]+\.js$/;

const CHUNK_FAILED_TEXT = "Couldn't load this part of PlotOps";

async function openTask(page: Page, taskKey: string) {
    await boardCard(page, taskKey).click();
    await expect(page.getByTestId("task-github-panel")).toBeVisible({
        timeout: 30_000,
    });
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
        await expect(page.locator(".ProseMirror").first()).toBeVisible({
            timeout: 30_000,
        });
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
        await expect(page.locator(".ProseMirror")).toHaveCount(0);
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
            dialog.getByRole("status", { name: "Loading" })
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
            page.getByText("Create your PlotOps account").first()
        ).toBeVisible();

        for (const route of heldRequests) await route.continue();
        // Long enough for a started demo to leave for its Board.
        await page.waitForTimeout(1000);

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
        page,
    }) => {
        await enterGuestDemo(page);
        // A reload drops the seed the demo started from out of memory.
        await page.route(SEED_CHUNK, (route) => route.abort());
        await page.reload();
        await expect(boardCard(page, "FEAT-1")).toBeVisible({
            timeout: 30_000,
        });
        await page.getByRole("button", { name: "Account menu" }).click();
        await page.getByRole("menuitem", { name: "Reset demo" }).click();

        await expect(page.getByText("Couldn't reset the demo")).toBeVisible();
        await expect(
            page.getByRole("button", { name: "Reload page" })
        ).toBeVisible();
        await expect(boardCard(page, "FEAT-1")).toBeVisible();
    });
});
