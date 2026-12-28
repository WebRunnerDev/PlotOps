import { expect, test } from "@playwright/test";

import {
    authE2ESkipReason,
    isAuthE2EEnabled,
    signInAs,
} from "./helpers/auth-harness";

test.describe("Auth session restore — no sign-in flash", () => {
    test("live session reload never paints #email before /home", async ({
        page,
    }) => {
        test.skip(!isAuthE2EEnabled(), authE2ESkipReason());
        test.setTimeout(120_000);

        await signInAs(page, "a");

        // The prerendered `/` always holds the form, under a mask while a session
        // is saved: look at what is on top of the field, not whether it exists.
        let sawEmailField = false;
        await page.exposeFunction("plotopsSawEmail", () => {
            sawEmailField = true;
        });
        await page.addInitScript(() => {
            const look = () => {
                const box = document
                    .querySelector("#email")
                    ?.getBoundingClientRect();
                const top =
                    box &&
                    document.elementFromPoint(
                        box.x + box.width / 2,
                        box.y + box.height / 2
                    );
                if (top?.id === "email") {
                    void (
                        globalThis as unknown as {
                            plotopsSawEmail?: () => void;
                        }
                    ).plotopsSawEmail?.();
                }
                requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
        });

        await page.goto("/", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/\/home/, { timeout: 45_000 });

        expect(sawEmailField, "LoginForm #email painted during restore").toBe(
            false
        );
    });
});
