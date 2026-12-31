import { expect, type Locator, type Page, test } from "@playwright/test";

import { enterGuestDemo } from "./helpers/guest-watch";

/** The demo Project without a Repository (`guest-demo-seed.ts`). */
const PLAIN_PROJECT_ID = "b0000000-0000-4000-8000-000000000011";

async function expandFirstBoard(page: Page): Promise<Locator> {
    const card = page
        .getByRole("listitem")
        .filter({ has: page.locator("[data-slot=collapsible-trigger]") })
        .first();
    await card.locator("[data-slot=collapsible-trigger]").click();
    await expect(card.getByLabel("Board name")).toBeVisible();
    return card;
}

/** Open the settings of the Project on screen and expand its first Board. */
async function openFirstBoard(page: Page): Promise<Locator> {
    const project = new URL(page.url()).pathname.split("/")[2];
    await page.goto(`/projects/${project}/settings?section=boards`);
    return expandFirstBoard(page);
}

test.describe("Board settings (TASK-348)", () => {
    test("a Development Board has three titled sections, its switch first in Git", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const card = await openFirstBoard(page);

        await expect(card.getByRole("heading", { level: 3 })).toHaveText([
            "General",
            "Git",
            "New tasks",
        ]);
        const git = card.getByRole("region", { name: "Git" });
        await expect(
            git.getByRole("checkbox", { name: "Development board" })
        ).toBeChecked();
        await expect(
            git
                .locator("input:visible, textarea, button, [role=checkbox]")
                .first()
        ).toHaveAccessibleName("Development board");
        await expect(git.getByLabel(/^Base branch in /)).toHaveCount(2);
        await expect(git.getByLabel(/^Allowed head patterns/)).toBeVisible();
        await expect(git.getByLabel(/^After a PR merges/)).toBeVisible();
        await expect(
            card
                .getByRole("region", { name: "New tasks" })
                .getByLabel("Default task type")
        ).toBeVisible();
    });

    test("Tab goes through the fields from top to bottom", async ({
        browserName,
        page,
    }) => {
        test.skip(
            browserName === "webkit",
            "Safari tabs to buttons only with Option+Tab."
        );
        await enterGuestDemo(page);
        const card = await openFirstBoard(page);
        // An edit, so that Save takes focus too.
        await card.getByLabel("Board name").fill("Renamed");

        const stops = [
            card.getByRole("checkbox", { name: "Development board" }),
            card.getByLabel(/^Base branch in /).first(),
            card.getByLabel(/^Base branch in /).last(),
            card.getByLabel(/^Allowed head patterns/),
            card.getByLabel(/^After a PR merges/),
            card.getByLabel("Default task type"),
            card.getByRole("checkbox", { name: "Auto-assign tasks to me" }),
            card.getByRole("button", { exact: true, name: "Save" }),
        ];
        let above = 0;
        for (const stop of stops) {
            await page.keyboard.press("Tab");
            await expect(stop).toBeFocused();
            // From the card's top: Tab may scroll the page.
            const [box, cardBox] = await Promise.all([
                stop.boundingBox(),
                card.boundingBox(),
            ]);
            const top = (box?.y ?? 0) - (cardBox?.y ?? 0);
            expect(top).toBeGreaterThan(above);
            above = top;
        }
    });

    test("hints are plain text, and fields of a section share one width", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        const card = await openFirstBoard(page);

        const hint = card.getByText(/^Branches not matching any pattern/);
        await expect(hint).toHaveCSS("text-transform", "none");
        await expect(hint).not.toHaveCSS("font-family", /Mono/);

        const widths = await Promise.all(
            [
                card.getByLabel("Board name"),
                card.getByLabel(/^Base branch in /).first(),
                card.getByLabel(/^Allowed head patterns/),
                card.getByLabel(/^After a PR merges/),
                card.getByLabel("Default task type"),
            ].map(async (field) => {
                const box = await field.boundingBox();
                return box?.width;
            })
        );
        expect(new Set(widths).size).toBe(1);
    });

    test("every field of a Development Board is saved", async ({ page }) => {
        await enterGuestDemo(page);
        let card = await openFirstBoard(page);

        await card.getByLabel("Board name").fill("Core");
        await card
            .getByLabel(/^Base branch in /)
            .first()
            .fill("trunk");
        await card
            .getByLabel(/^Base branch in /)
            .last()
            .fill("release");
        await card.getByLabel(/^Allowed head patterns/).fill("release/*");
        await card.getByLabel(/^After a PR merges/).click();
        await page.getByRole("option", { name: "Don't move" }).click();
        await card.getByLabel("Default task type").click();
        await page.getByRole("option", { name: "Bug" }).click();
        const assign = card.getByRole("checkbox", {
            name: "Auto-assign tasks to me",
        });
        const assigned = await assign.isChecked();
        await assign.click();
        await card.getByRole("button", { exact: true, name: "Save" }).click();
        await expect(page.getByText("Board saved")).toBeVisible();

        await page.reload();
        card = await expandFirstBoard(page);
        await expect(card.getByLabel("Board name")).toHaveValue("Core");
        await expect(card.getByLabel(/^Base branch in /).first()).toHaveValue(
            "trunk"
        );
        await expect(card.getByLabel(/^Base branch in /).last()).toHaveValue(
            "release"
        );
        await expect(card.getByLabel(/^Allowed head patterns/)).toHaveValue(
            "release/*"
        );
        await expect(card.getByLabel(/^After a PR merges/)).toContainText(
            "Don't move"
        );
        await expect(card.getByLabel("Default task type")).toContainText("Bug");
        await expect(
            card.getByRole("checkbox", { name: "Auto-assign tasks to me" })
        ).toBeChecked({ checked: !assigned });
    });

    test("a Development Board without a Base branch cannot be saved; switched to a regular one, it is", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        let card = await openFirstBoard(page);
        const save = card.getByRole("button", { exact: true, name: "Save" });

        await card.getByLabel("Board name").fill("Core");
        await card
            .getByLabel(/^Base branch in /)
            .first()
            .fill("");
        await expect(save).toBeDisabled();

        await card.getByRole("checkbox", { name: "Development board" }).click();
        await expect(card.getByLabel(/^Base branch in /)).toHaveCount(0);
        await expect(card.getByLabel(/^Allowed head patterns/)).toHaveCount(0);
        await expect(card.getByLabel(/^After a PR merges/)).toHaveCount(0);
        await save.click();
        await expect(page.getByText("Board saved")).toBeVisible();

        await page.reload();
        card = await expandFirstBoard(page);
        await expect(card.getByLabel("Board name")).toHaveValue("Core");
        await expect(
            card.getByRole("checkbox", { name: "Development board" })
        ).not.toBeChecked();
    });

    test("a Project without a Repository has no Git section and says why its only Board stays", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await page.goto(
            `/projects/${PLAIN_PROJECT_ID}/settings?section=boards`
        );
        const card = await expandFirstBoard(page);

        await expect(card.getByRole("heading", { level: 3 })).toHaveText([
            "General",
            "New tasks",
        ]);
        await expect(
            card.getByRole("button", { name: "Delete board" })
        ).toHaveAccessibleDescription(/A project keeps at least one board/);
    });
});
