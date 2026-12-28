import { expect, test } from "@playwright/test";

import {
    editTaskComment,
    enterGuestDemo,
    openSeededTaskDrawer,
    postTaskComment,
    setSelfWatch,
    watchToggle,
} from "./helpers/guest-watch";

test.describe("Guest Comment create enrolls Watcher", () => {
    test("Guest who is not watching creates a Comment → Watching", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await openSeededTaskDrawer(page);

        await setSelfWatch(page, false);
        await expect(watchToggle(page)).toHaveAttribute(
            "data-watching",
            "false"
        );

        const body = `Enroll watch comment ${Date.now()}`;
        await postTaskComment(page, body);

        await expect(watchToggle(page)).toHaveAttribute(
            "data-watching",
            "true",
            { timeout: 15_000 }
        );
        const watchers = page.getByTestId("task-watchers");
        await expect(
            watchers.getByText(/No watchers yet|Пока никого нет/i)
        ).toHaveCount(0);
        // Avatar fallback is first two letters of Demo Guest — listed Watcher.
        await expect(watchers.getByText("DE")).toBeVisible();
    });

    test("Editing a Comment after Unwatch does not re-enroll Watch", async ({
        page,
    }) => {
        await enterGuestDemo(page);
        await openSeededTaskDrawer(page);

        await setSelfWatch(page, false);
        const body = `Edit stickiness comment ${Date.now()}`;
        await postTaskComment(page, body);
        await expect(watchToggle(page)).toHaveAttribute(
            "data-watching",
            "true",
            { timeout: 15_000 }
        );

        await setSelfWatch(page, false);
        await expect(watchToggle(page)).toHaveAttribute(
            "data-watching",
            "false"
        );

        const edited = `${body} (edited)`;
        await editTaskComment(page, body, edited);

        await expect(watchToggle(page)).toHaveAttribute(
            "data-watching",
            "false"
        );
    });
});
