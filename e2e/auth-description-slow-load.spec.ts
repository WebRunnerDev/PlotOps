import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";

import {
    authDescriptionEditor,
    authE2ESkipReason,
    isAuthE2EEnabled,
    openAuthSharedTaskDrawer,
    resetAuthSharedTaskDescription,
    signInAs,
} from "./helpers/auth-harness";

const TASK_ID = "c0000000-0000-4000-8000-000000000030";
const SAVED = "<p>Saved Description that only gets viewed.</p>";

function sql(statement: string): string {
    return execFileSync(
        "docker",
        [
            "exec",
            "-i",
            "supabase_db_PlotOps",
            "psql",
            "-U",
            "postgres",
            "-tAc",
            statement,
        ],
        { encoding: "utf8" }
    ).trim();
}

/**
 * Prod incident 2026-12-08: opening a Task and closing it wiped its
 * Description. The drawer keeps the editor read-only until the saved
 * Description loads, then makes it editable while it still holds "";
 * TipTap's `setEditable` emitted `update`, which the drawer took for the
 * person's edit and saved as null on close. Only shows when the details
 * request is slower than the editor chunk, as it is over a real network.
 */
test.describe("Description survives a slow details load", () => {
    test.afterEach(() => {
        if (isAuthE2EEnabled()) resetAuthSharedTaskDescription();
    });

    test("viewing a Task and closing it keeps its Description", async ({
        page,
    }) => {
        test.skip(!isAuthE2EEnabled(), authE2ESkipReason());
        test.setTimeout(120_000);

        sql(
            `update public.tasks set description = '${SAVED}' where id = '${TASK_ID}'`
        );
        await signInAs(page, "a");

        // Hold back only the drawer's details select (the one with `description`).
        await page.route(
            (url) =>
                url.pathname.endsWith("/rest/v1/tasks") &&
                url.searchParams.get("id") === `eq.${TASK_ID}` &&
                (url.searchParams.get("select") ?? "").includes("description"),
            async (route) => {
                await new Promise((resolve) => setTimeout(resolve, 2500));
                await route.continue();
            }
        );

        await openAuthSharedTaskDrawer(page);
        await expect(authDescriptionEditor(page)).toContainText(
            "Saved Description that only gets viewed.",
            { timeout: 15_000 }
        );

        await page.keyboard.press("Escape");
        await expect(page.getByTestId("task-watchers")).toHaveCount(0, {
            timeout: 15_000,
        });
        // A save that must not happen has no event to wait for: give a wrong
        // one time to land before reading the row.
        // eslint-disable-next-line no-restricted-properties
        await page.waitForTimeout(1500);

        expect(
            sql(
                `select coalesce(description, '<NULL>') from public.tasks where id = '${TASK_ID}'`
            )
        ).toBe(SAVED);
    });
});
