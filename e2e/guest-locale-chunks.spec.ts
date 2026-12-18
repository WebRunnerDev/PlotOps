import { expect, type Page, test } from "@playwright/test";

import {
    enterGuestDemo,
    goToNotificationsFromBell,
} from "./helpers/guest-watch";

/** Each UI language's text is its own chunk (TASK-211); the browser is en-US. */
const EN_CHUNK = /\/assets\/en-[\w-]+\.js$/;
const RU_CHUNK = /\/assets\/ru-[\w-]+\.js$/;

function countRequests(page: Page, chunk: RegExp): () => number {
    let count = 0;
    page.on("request", (request) => {
        if (chunk.test(request.url())) count += 1;
    });
    return () => count;
}

test.describe("UI text loads by language", () => {
    test("an English visitor downloads the English text only", async ({
        page,
    }) => {
        const english = countRequests(page, EN_CHUNK);
        const russian = countRequests(page, RU_CHUNK);

        await page.goto("/sign-in");
        await expect(page.getByTestId("guest-try-demo")).toBeVisible();
        await page.waitForLoadState("load");

        expect(english()).toBeGreaterThan(0);
        expect(russian()).toBe(0);
    });

    test("switching to Russian downloads and shows the Russian text", async ({
        page,
    }) => {
        const russian = countRequests(page, RU_CHUNK);
        await page.goto("/sign-in");
        const switcher = page.getByRole("group", { name: "Language" });

        await switcher.getByRole("button", { name: "ru" }).click();

        // The switcher's own label is now Russian text.
        await expect(page.getByRole("group", { name: "Язык" })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("lang", "ru");
        expect(russian()).toBeGreaterThan(0);
    });

    test("the command palette finds a page by its Russian keyword in the English UI", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await page.keyboard.press("ControlOrMeta+k");
        const palette = page.getByRole("dialog", { name: "Command palette" });

        await palette.getByRole("combobox").fill("планирование");

        await expect(
            palette.getByRole("option", { name: /Backlog/ }).first()
        ).toBeVisible({ timeout: 15_000 });
    });

    test("Notification search finds a Russian phrase in the English UI", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await goToNotificationsFromBell(page);
        const search = page.getByTestId("notifications-search");

        await search.fill("назначили");
        await search.press("Enter");

        await expect(page.getByText("You were assigned")).toBeVisible({
            timeout: 15_000,
        });
    });
});

test.describe("UI text loads by language in a Russian browser", () => {
    test.use({ locale: "ru-RU" });

    test("a Russian visitor downloads the Russian text only", async ({
        page,
    }) => {
        const english = countRequests(page, EN_CHUNK);
        const russian = countRequests(page, RU_CHUNK);

        await page.goto("/sign-in");
        await expect(page.getByRole("group", { name: "Язык" })).toBeVisible();
        await page.waitForLoadState("load");

        expect(russian()).toBeGreaterThan(0);
        expect(english()).toBe(0);
    });
});
