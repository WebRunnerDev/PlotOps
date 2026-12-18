import { expect, type Page, test } from "@playwright/test";

import { enterGuestDemo, openSeededTaskDrawer } from "./helpers/guest-watch";

/** Adds `count` root Comments to the seeded Task's Guest sandbox, then reloads. */
async function seedThreads(page: Page, count: number): Promise<void> {
    await page.evaluate((total) => {
        for (const key of Object.keys(sessionStorage)) {
            const raw = sessionStorage.getItem(key) ?? "";
            if (!raw.includes('"sandbox"')) continue;
            const session = JSON.parse(raw);
            const template = session.sandbox.comments[0];
            for (let index = 0; index < total; index += 1) {
                session.sandbox.comments.push({
                    ...template,
                    body: `<p>Seeded thread ${index}</p>`,
                    createdAt: new Date(
                        Date.UTC(2026, 0, 1, 0, index)
                    ).toISOString(),
                    id: crypto.randomUUID(),
                    parentId: null,
                });
            }
            sessionStorage.setItem(key, JSON.stringify(session));
        }
    }, count);
    await page.reload();
}

test.describe("Task Comments load a page of threads at a time (TASK-224)", () => {
    test.beforeEach(async ({ page }) => {
        await enterGuestDemo(page);
        // 22 seeded threads + the Task's own thread and its reply: 24.
        await seedThreads(page, 22);
        await openSeededTaskDrawer(page);
    });

    test("a Task with more than 20 threads shows the newest and Show more", async ({
        page,
    }) => {
        const section = page.locator("[data-task-comments]");

        await expect(
            section.getByRole("button", { name: "Show more" })
        ).toBeVisible();
        await expect(section.getByText("Comments (24)")).toBeVisible();
        await expect(
            section.getByText("Seeded thread 1", { exact: true })
        ).toHaveCount(0);
    });

    test("Show more loads the earlier threads and hands focus to the heading", async ({
        page,
    }) => {
        const section = page.locator("[data-task-comments]");
        const more = section.getByRole("button", { name: "Show more" });

        await more.focus();
        await page.keyboard.press("Enter");

        await expect(
            section.getByText("Seeded thread 0", { exact: true })
        ).toBeVisible();
        await expect(more).toBeHidden();
        await expect(
            section.getByRole("heading", { name: "Comments (24)" })
        ).toBeFocused();
    });
});
