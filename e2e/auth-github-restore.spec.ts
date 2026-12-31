import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import {
    AUTH_E2E_USERS,
    authE2ESkipReason,
    isAuthE2EEnabled,
    signInAs,
} from "./helpers/auth-harness";

const USER = AUTH_E2E_USERS.a;
const TOKEN_KEY = "plotops_github_provider_token";

/** How the server answers a request for the stored GitHub token (ADR 0044). */
type TokenAnswer = "no_stored_token" | "stored";

/**
 * GitHub is linked to the user (as Supabase Auth reports it), and the Edge
 * Function and GitHub answer from here: no real account is involved.
 */
async function linkGithub(context: BrowserContext, answer: TokenAnswer) {
    await context.route("**/auth/v1/user", async (route) => {
        const response = await route.fetch();
        const user = (await response.json()) as object;
        await route.fulfill({ json: withGithub(user), response });
    });
    await context.route("**/auth/v1/token*", async (route) => {
        const response = await route.fetch();
        const session = (await response.json()) as { user: object };
        await route.fulfill({
            json: { ...session, user: withGithub(session.user) },
            response,
        });
    });
    const headers = { "Access-Control-Allow-Origin": "*" };
    await context.route("**/functions/v1/github-token-refresh", (route) =>
        answer === "stored"
            ? route.fulfill({
                  headers,
                  json: {
                      accessToken: "ghu_restored",
                      expiresIn: 28_800,
                      userId: USER.id,
                  },
              })
            : route.fulfill({ headers, json: { error: answer }, status: 404 })
    );
    await context.route("https://api.github.com/**", (route) =>
        route.fulfill({ headers, json: { id: 4242, login: "octo" } })
    );
}

async function openGithubSettings(page: Page) {
    await page
        .getByRole("button", { name: /^GitHub integration/ })
        .click({ timeout: 45_000 });
}

function tokenIn(page: Page): Promise<null | string> {
    return page.evaluate((key) => sessionStorage.getItem(key), TOKEN_KEY);
}

test.describe("GitHub stays connected (ADR 0044)", () => {
    test.beforeEach(() => {
        test.skip(!isAuthE2EEnabled(), authE2ESkipReason());
        test.setTimeout(120_000);
    });

    test("a reopened browser has GitHub without a reconnect or a reload", async ({
        browser,
        context,
        page,
    }) => {
        await signInAs(page, "a");
        // Closing the browser keeps localStorage (the PlotOps session) only.
        const reopened = await browser.newContext({
            storageState: await context.storageState(),
        });
        await linkGithub(reopened, "stored");
        const tab = await reopened.newPage();

        await tab.goto("/settings");
        await openGithubSettings(tab);

        await expect(tab.getByText("Valid", { exact: true })).toBeVisible();
        await expect(
            tab.getByRole("button", { name: /Reconnect GitHub/ })
        ).toHaveCount(0);
        expect(await tokenIn(tab)).toContain("ghu_restored");
        expect(
            await tab.evaluate(() => JSON.stringify({ ...localStorage }))
        ).not.toMatch(/gh[ur]_/);
        await reopened.close();
    });

    test("a sign-in by email after a sign-out has GitHub again", async ({
        context,
        page,
    }) => {
        await linkGithub(context, "stored");
        await signInAs(page, "a");
        await expect.poll(() => tokenIn(page)).toContain("ghu_restored");

        await page.getByRole("button", { name: "Account menu" }).click();
        await page
            .getByRole("menuitem", { name: "Sign out of account" })
            .click();
        await page
            .getByRole("dialog")
            .getByRole("button", { name: "Sign out" })
            .click();
        await expect(page).toHaveURL(/\/sign-in/, { timeout: 30_000 });
        expect(await tokenIn(page)).toBeNull();

        await signInAs(page, "a");

        await expect.poll(() => tokenIn(page)).toContain("ghu_restored");
    });

    test("nothing stored on the server leaves the usual reconnect button", async ({
        context,
        page,
    }) => {
        await linkGithub(context, "no_stored_token");
        await signInAs(page, "a");

        await page.goto("/settings");
        await openGithubSettings(page);

        await expect(
            page.getByRole("button", { name: "Reconnect GitHub" })
        ).toBeEnabled();
    });
});

function withGithub(user: object) {
    return {
        ...user,
        app_metadata: { provider: "email", providers: ["email", "github"] },
    };
}
