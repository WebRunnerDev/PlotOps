import { expect, test } from "@playwright/test";

import {
    enterGuestDemo,
    GUEST_SEEDED_TASK_KEY,
    openSeededTaskDrawer,
} from "./helpers/guest-watch";

const MENTIONED_TASK_KEY = "FEAT-2";
const DRAFT_TEXT = "Draft kept when following a mention";

test.describe("Description #Task mention (#444 CL-5)", () => {
    test("following a mention while editing keeps the unsaved text", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await openSeededTaskDrawer(page, GUEST_SEEDED_TASK_KEY);
        const firstTaskUrl = page.url();

        // RichTextEditor puts `id` on the ProseMirror node itself.
        const editor = page.locator("#task-description");
        await editor.click();
        await page.keyboard.press("ControlOrMeta+End");
        await page.keyboard.press("Enter");
        await page.keyboard.type(`${DRAFT_TEXT} #${MENTIONED_TASK_KEY}`);
        await page.keyboard.press("Enter"); // pick the suggested Task
        const mention = editor.locator('[data-type="taskMention"]', {
            hasText: MENTIONED_TASK_KEY,
        });
        await expect(mention).toBeVisible();

        // Still editing: no blur has saved the text yet.
        await mention.click();
        await expect(page).not.toHaveURL(firstTaskUrl, { timeout: 15_000 });
        await expect(page.locator("#task-description")).not.toContainText(
            DRAFT_TEXT
        );

        await page.goto(firstTaskUrl);
        await expect(page.locator("#task-description")).toContainText(
            DRAFT_TEXT,
            { timeout: 30_000 }
        );
    });
});
