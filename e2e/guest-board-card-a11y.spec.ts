import { expect, type Locator, type Page, test } from "@playwright/test";

import { dragLiveRegion, pickUp } from "./helpers/drag";
import {
    boardCard,
    enterGuestDemo,
    GUEST_DEMO_ACTOR_NAME,
    GUEST_SEEDED_TASK_KEY,
} from "./helpers/guest-watch";

/** What a screen reader hears for the seeded FEAT-1 card (high Priority, Demo Guest). */
const SEEDED_CARD_NAME = `${GUEST_SEEDED_TASK_KEY}: Wire guest sign-in CTA, Priority: High, Assignee: ${GUEST_DEMO_ACTOR_NAME}`;

function seededCard(page: Page): Locator {
    return page.getByRole("button", { exact: true, name: SEEDED_CARD_NAME });
}

/**
 * A card's select checkbox, by its Task key. An open drawer hides the board
 * from the accessibility tree: read it then with `includeHidden`.
 */
function selectCheckbox(
    page: Page,
    taskKey: string,
    { includeHidden = false } = {}
): Locator {
    return page.getByRole("checkbox", {
        exact: true,
        includeHidden,
        name: `Select task ${taskKey}`,
    });
}

test.describe("Kanban card for screen readers", () => {
    test("names its key, title, Priority and Assignee", async ({ page }) => {
        await enterGuestDemo(page);

        await expect(seededCard(page)).toBeVisible();
    });

    test("its select checkbox is not inside a button", async ({ page }) => {
        await enterGuestDemo(page);

        const checkbox = selectCheckbox(page, GUEST_SEEDED_TASK_KEY);
        await expect(checkbox).toHaveCount(1);
        expect(
            await checkbox.evaluate((element) =>
                Boolean(
                    element.parentElement?.closest('button, [role="button"]')
                )
            )
        ).toBe(false);
    });

    test("Enter on the card opens the Task", async ({ page }) => {
        await enterGuestDemo(page);

        await seededCard(page).focus();
        await page.keyboard.press("Enter");

        await expect(page).toHaveURL(/[?&]task=/, { timeout: 15_000 });
    });

    test("Space on the card picks it up instead of opening the Task (TASK-255)", async ({
        page,
    }) => {
        await enterGuestDemo(page);

        await expect(seededCard(page)).toHaveAccessibleDescription(
            /^To pick up a Task, press Space\..*Escape or Tab to cancel\. Enter opens the Task\.$/
        );
        await seededCard(page).focus();
        await pickUp(page, GUEST_SEEDED_TASK_KEY);
        await page.keyboard.press("Escape");

        await expect(dragLiveRegion(page)).toContainText(
            `Cancelled moving ${GUEST_SEEDED_TASK_KEY}.`
        );
        await expect(page).not.toHaveURL(/[?&]task=/);
    });

    test("Space on its checkbox selects the card without opening the Task", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const urls: string[] = [];
        page.on("framenavigated", (frame) => {
            if (frame === page.mainFrame()) urls.push(frame.url());
        });

        const checkbox = selectCheckbox(page, GUEST_SEEDED_TASK_KEY);
        await checkbox.focus();
        await page.keyboard.press("Space");
        await expect(checkbox).toBeChecked();

        // Then open another Task. A drawer the Space wrongly opened would
        // have put FEAT-1 in the URL before this one's FEAT-2.
        await boardCard(page, "FEAT-2").focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]task=FEAT-2\b/, { timeout: 15_000 });
        expect(urls.filter((url) => /[?&]task=FEAT-1\b/.test(url))).toEqual([]);
    });

    test("Enter on the card opens the Task and leaves selection alone while another card is selected", async ({
        page,
    }) => {
        await page.clock.install();
        await enterGuestDemo(page);

        await selectCheckbox(page, "FEAT-2").focus();
        await page.keyboard.press("Space");
        await expect(selectCheckbox(page, "FEAT-2")).toBeChecked();

        await seededCard(page).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]task=FEAT-1\b/, {
            timeout: 15_000,
        });

        // A click on a card while another is selected toggles it after
        // the double-click window; run past it.
        await page.clock.runFor(1000);
        expect(
            await selectCheckbox(page, GUEST_SEEDED_TASK_KEY, {
                includeHidden: true,
            }).isChecked()
        ).toBe(false);
    });
});
