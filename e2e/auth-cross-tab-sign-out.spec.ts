import { expect, test } from "@playwright/test";

import {
    authE2ESkipReason,
    isAuthE2EEnabled,
    signInAs,
} from "./helpers/auth-harness";

test.describe("Sign-out in another tab (#444 CL-6)", () => {
    test("the other tab leaves the app for /sign-in", async ({ page }) => {
        test.skip(!isAuthE2EEnabled(), authE2ESkipReason());
        test.setTimeout(120_000);

        await signInAs(page, "a");
        const otherTab = await page.context().newPage();
        await otherTab.goto("/home");
        await expect(otherTab).toHaveURL(/\/home/, { timeout: 45_000 });

        await page
            .getByRole("button", { name: /^(Account menu|Меню аккаунта)$/ })
            .click();
        await page
            .getByRole("menuitem", {
                name: /^(Sign out of account|Выйти из аккаунта)$/,
            })
            .click();
        await page
            .getByRole("dialog")
            .getByRole("button", { name: /^(Sign out|Выйти)$/ })
            .click();
        await expect(page).toHaveURL(/\/sign-in/, { timeout: 30_000 });

        // No navigation in the other tab: only the Auth event reaches it.
        await expect(otherTab).toHaveURL(/\/sign-in/, { timeout: 30_000 });
    });
});
